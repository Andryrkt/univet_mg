import type { Prisma, PrismaClient, RecurringExpense } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";
import { localDayKey } from "@/lib/local-day";
import { isMonthKey, localMonthKey, shiftMonth } from "@/lib/expense-report";

type Db = PrismaClient | Prisma.TransactionClient;

// Les rappels remontent au plus 3 mois en arrière (mois courant compris) :
// au-delà, un oubli ancien n'est plus proposé.
export const DUE_WINDOW_MONTHS = 3;

export type DueOccurrence = { recurringExpenseId: string; month: string; dueDay: string; overdue: boolean };

// Mois d'un modèle encore à enregistrer, sans tenir compte des dépenses déjà
// saisies : mois de la fenêtre depuis son premier mois, hors mois ignorés ;
// le mois courant seulement une fois le jour prévu atteint.
export function candidateMonths(template: Pick<RecurringExpense, "startMonth" | "dayOfMonth" | "skippedMonths">, now: Date, tzOffset: number): string[] {
  const current = localMonthKey(now, tzOffset);
  const today = Number(localDayKey(now, tzOffset).slice(8, 10));
  const months: string[] = [];
  for (let i = DUE_WINDOW_MONTHS - 1; i >= 0; i--) {
    const month = shiftMonth(current, -i);
    if (month < template.startMonth || template.skippedMonths.includes(month)) continue;
    if (month === current && today < template.dayOfMonth) continue;
    months.push(month);
  }
  return months;
}

// Dépenses qui « règlent » un mois : ni annulées ni refusées (une dépense à
// valider compte comme saisie).
const HANDLING_EXPENSE = { cancelledAt: null, approvalStatus: { not: "REJECTED" } } satisfies Prisma.ExpenseWhereInput;

export async function dueOccurrences(db: Db, now: Date, tzOffset: number): Promise<DueOccurrence[]> {
  const templates = await db.recurringExpense.findMany({ where: { isActive: true } });
  const candidates = templates.flatMap((t) => candidateMonths(t, now, tzOffset).map((month) => ({ t, month })));
  if (candidates.length === 0) return [];
  const handled = await db.expense.findMany({
    where: {
      ...HANDLING_EXPENSE,
      recurringExpenseId: { in: templates.map((t) => t.id) },
      recurringMonth: { in: Array.from(new Set(candidates.map((c) => c.month))) },
    },
    select: { recurringExpenseId: true, recurringMonth: true },
  });
  const done = new Set(handled.map((h) => `${h.recurringExpenseId}|${h.recurringMonth}`));
  const current = localMonthKey(now, tzOffset);
  return candidates
    .filter((c) => !done.has(`${c.t.id}|${c.month}`))
    .map((c) => ({
      recurringExpenseId: c.t.id,
      month: c.month,
      dueDay: `${c.month}-${String(c.t.dayOfMonth).padStart(2, "0")}`,
      overdue: c.month < current,
    }))
    .sort((a, b) => a.dueDay.localeCompare(b.dueDay));
}

// Avant d'enregistrer la dépense d'un mois d'un modèle : verrou sur le modèle
// (deux saisies simultanées ne créent pas deux loyers) puis vérification que
// ce mois est bien encore à enregistrer.
export async function assertOccurrenceDue(tx: Prisma.TransactionClient, recurringExpenseId: string, month: unknown, tzOffset: number) {
  if (typeof month !== "string" || !isMonthKey(month)) throw new ApiError(400, "Mois de la dépense récurrente invalide");
  await tx.$queryRaw`SELECT "id" FROM "RecurringExpense" WHERE "id" = ${recurringExpenseId} FOR UPDATE`;
  const template = await tx.recurringExpense.findUnique({ where: { id: recurringExpenseId } });
  if (!template) throw new ApiError(404, "Dépense récurrente introuvable");
  if (!template.isActive) throw new ApiError(409, "Cette dépense récurrente est désactivée");
  if (!candidateMonths(template, new Date(), tzOffset).includes(month)) {
    throw new ApiError(409, "Ce mois n'est pas à enregistrer pour cette dépense récurrente");
  }
  const existing = await tx.expense.findFirst({ where: { ...HANDLING_EXPENSE, recurringExpenseId, recurringMonth: month }, select: { id: true } });
  if (existing) throw new ApiError(409, "Cette dépense récurrente est déjà enregistrée pour ce mois");
  return template;
}

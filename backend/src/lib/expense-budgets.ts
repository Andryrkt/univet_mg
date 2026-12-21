import type { Prisma, PrismaClient } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";
import { COUNTED_EXPENSE } from "@/lib/expense-status";
import { localMonthStart, shiftMonth } from "@/lib/expense-report";
import { categoryLabel } from "@/lib/expense-categories";

type Db = PrismaClient | Prisma.TransactionClient;

// Part du budget à partir de laquelle la jauge passe en alerte.
export const BUDGET_WARNING_RATIO = 0.8;

export type BudgetLine = {
  categoryId: string;
  // la catégorie et ses sous-catégories, dont les dépenses comptent dans ce budget
  categoryIds: string[];
  name: string;
  budget: number;
  spent: number;
  pending: number;
  remaining: number;
  status: "ok" | "warning" | "over";
};

// Budget saisi : absent = inchangé, vide ou 0 = pas de budget, sinon montant positif.
export function parseBudget(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const value = Number(String(raw).replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(value) || value < 0) throw new ApiError(400, "Le budget mensuel doit être un montant positif");
  return value === 0 ? null : Math.round(value * 100) / 100;
}

export function budgetStatus(spent: number, budget: number): BudgetLine["status"] {
  if (spent > budget) return "over";
  if (spent >= budget * BUDGET_WARNING_RATIO) return "warning";
  return "ok";
}

// Consommation des budgets d'un mois local (« AAAA-MM »), tous emplacements :
// dépenses qui comptent, plus à part celles encore à valider.
export async function computeBudgets(db: Db, month: string, tzOffset: number): Promise<BudgetLine[]> {
  const categories = await db.expenseCategory.findMany({
    where: { monthlyBudget: { not: null } },
    select: {
      id: true,
      name: true,
      monthlyBudget: true,
      parent: { select: { name: true } },
      children: { select: { id: true } },
    },
    orderBy: { name: "asc" },
  });
  if (categories.length === 0) return [];
  const date = { gte: localMonthStart(month, tzOffset), lt: localMonthStart(shiftMonth(month, 1), tzOffset) };
  // Le budget d'une catégorie principale couvre aussi ses sous-catégories.
  const covered = new Map(categories.map((c) => [c.id, [c.id, ...c.children.map((child) => child.id)]]));
  const ids = Array.from(new Set(Array.from(covered.values()).flat()));
  const [spent, pending] = await Promise.all([
    db.expense.groupBy({ by: ["categoryId"], where: { ...COUNTED_EXPENSE, categoryId: { in: ids }, date }, _sum: { amount: true } }),
    db.expense.groupBy({
      by: ["categoryId"],
      where: { cancelledAt: null, approvalStatus: "PENDING", categoryId: { in: ids }, date },
      _sum: { amount: true },
    }),
  ]);
  const sumFor = (rows: typeof spent, id: string) =>
    (covered.get(id) ?? [id]).reduce((sum, cid) => sum + Number(String(rows.find((r) => r.categoryId === cid)?._sum.amount ?? 0)), 0);

  return categories
    .map((c) => {
      const budget = Number(String(c.monthlyBudget));
      const used = Math.round(sumFor(spent, c.id) * 100) / 100;
      return {
        categoryId: c.id,
        categoryIds: covered.get(c.id) ?? [c.id],
        name: categoryLabel(c),
        budget,
        spent: used,
        pending: Math.round(sumFor(pending, c.id) * 100) / 100,
        remaining: Math.round((budget - used) * 100) / 100,
        status: budgetStatus(used, budget),
      };
    })
    .sort((a, b) => b.spent / b.budget - a.spent / a.budget || a.name.localeCompare(b.name, "fr"));
}

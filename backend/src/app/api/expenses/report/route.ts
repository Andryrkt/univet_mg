import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { COUNTED_EXPENSE } from "@/lib/expense-status";
import { categoryLabels } from "@/lib/expense-categories";
import { GLOBAL_LOCATION } from "@/lib/expense-location";
import { buildExpenseReport, isMonthKey, localMonthKey, localMonthStart, monthWindow, shiftMonth } from "@/lib/expense-report";

const MONTH_CHOICES = [6, 12] as const;

// GET /api/expenses/report?months=6|12&month=AAAA-MM&locationId=&tzOffset=
// Évolution des dépenses sur les derniers mois (mois courant inclus) et
// répartition par catégorie du mois choisi (par défaut le mois courant),
// comparée au mois précédent. Dépenses annulées, à valider ou refusées exclues.
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));
    const monthsParam = Number(searchParams.get("months"));
    const months = MONTH_CHOICES.find((m) => m === monthsParam) ?? 6;
    const locationId = searchParams.get("locationId")?.trim() || undefined;

    const currentMonth = localMonthKey(new Date(), tzOffset);
    const window = monthWindow(currentMonth, months);
    const requested = searchParams.get("month");
    // Mois choisi : dans la fenêtre affichée, sinon le mois courant.
    const month = isMonthKey(requested) && window.includes(requested) ? requested : currentMonth;

    // Un mois de plus avant la fenêtre, pour comparer le premier mois affiché.
    const from = localMonthStart(shiftMonth(window[0], -1), tzOffset);
    const to = localMonthStart(shiftMonth(currentMonth, 1), tzOffset);

    const [rows, labels] = await Promise.all([
      prisma.expense.findMany({
        where: {
          ...COUNTED_EXPENSE,
          date: { gte: from, lt: to },
          ...(locationId === GLOBAL_LOCATION ? { locationId: null } : locationId ? { locationId } : {}),
        },
        select: { date: true, amount: true, method: true, categoryId: true },
      }),
      categoryLabels(),
    ]);

    const report = buildExpenseReport(
      rows.map((r) => ({ date: r.date, amount: Number(String(r.amount)), method: r.method, categoryId: r.categoryId })),
      labels,
      { window, month, tzOffset },
    );
    return NextResponse.json({ ...report, currentMonth });
  } catch (error) {
    return handleApiError(error);
  }
}

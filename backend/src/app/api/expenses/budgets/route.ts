import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { isMonthKey, localMonthKey } from "@/lib/expense-report";
import { computeBudgets } from "@/lib/expense-budgets";

// GET /api/expenses/budgets?month=AAAA-MM&tzOffset= — consommation des
// budgets mensuels par catégorie (mois courant par défaut), tous
// emplacements : dépensé, à valider, reste et état (ok, alerte, dépassé).
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));
    const requested = searchParams.get("month");
    const month = isMonthKey(requested) ? requested : localMonthKey(new Date(), tzOffset);
    const items = await computeBudgets(prisma, month, tzOffset);
    return NextResponse.json({ month, items });
  } catch (error) {
    return handleApiError(error);
  }
}

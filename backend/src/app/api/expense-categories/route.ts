import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { parseBudget } from "@/lib/expense-budgets";
import { CATEGORY_WITH_PARENT, validateParent } from "@/lib/expense-categories";
import { COUNTED_EXPENSE } from "@/lib/expense-status";
import { parseTzOffset } from "@/lib/local-day";
import { localMonthKey, localMonthStart, shiftMonth } from "@/lib/expense-report";

// GET /api/expense-categories[?stats=1&tzOffset=] — toutes les catégories
// (actives et désactivées), principales puis sous-catégories, avec leur
// catégorie principale. Avec stats : nombre et total des dépenses du mois
// en cours (dépenses qui comptent), et de quoi savoir si elle est utilisée.
export async function GET(request: Request) {
  try {
    await requireUser(request);
    const { searchParams } = new URL(request.url);
    const categories = await prisma.expenseCategory.findMany({
      ...CATEGORY_WITH_PARENT,
      orderBy: { name: "asc" },
    });
    if (searchParams.get("stats") !== "1") return NextResponse.json(categories);

    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));
    const month = localMonthKey(new Date(), tzOffset);
    const date = { gte: localMonthStart(month, tzOffset), lt: localMonthStart(shiftMonth(month, 1), tzOffset) };
    const [monthly, used, recurring, children] = await Promise.all([
      prisma.expense.groupBy({ by: ["categoryId"], where: { ...COUNTED_EXPENSE, date }, _count: true, _sum: { amount: true } }),
      prisma.expense.groupBy({ by: ["categoryId"], _count: true }),
      prisma.recurringExpense.groupBy({ by: ["categoryId"], _count: true }),
      prisma.expenseCategory.groupBy({ by: ["parentId"], where: { parentId: { not: null } }, _count: true }),
    ]);
    return NextResponse.json(
      categories.map((c) => {
        const m = monthly.find((g) => g.categoryId === c.id);
        return {
          ...c,
          stats: {
            month,
            monthCount: m?._count ?? 0,
            monthTotal: Number(String(m?._sum.amount ?? 0)),
            expenseCount: used.find((g) => g.categoryId === c.id)?._count ?? 0,
            recurringCount: recurring.find((g) => g.categoryId === c.id)?._count ?? 0,
            childrenCount: children.find((g) => g.parentId === c.id)?._count ?? 0,
          },
        };
      }),
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
    if (!name) throw new ApiError(400, "Le nom est requis");
    if (await prisma.expenseCategory.findUnique({ where: { name } })) throw new ApiError(409, `La catégorie « ${name} » existe déjà`);

    const category = await prisma.expenseCategory.create({
      data: { name, monthlyBudget: parseBudget(body.monthlyBudget) ?? null, parentId: await validateParent(body.parentId) },
      ...CATEGORY_WITH_PARENT,
    });
    return NextResponse.json(category, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

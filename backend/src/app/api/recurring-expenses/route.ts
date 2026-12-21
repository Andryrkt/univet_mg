import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { localMonthKey } from "@/lib/expense-report";
import { parseRecurringInput, recurringInclude } from "@/lib/recurring-input";
import { assertGlobalIsOther } from "@/lib/expense-location";

// Modèles de dépenses récurrentes (Admin/Modérateur).
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const items = await prisma.recurringExpense.findMany({
      include: recurringInclude,
      orderBy: [{ isActive: "desc" }, { dayOfMonth: "asc" }, { name: "asc" }],
    });
    return NextResponse.json(items);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const data = await parseRecurringInput(body, false);
    assertGlobalIsOther(data.locationId as string | null, data.method as string);
    // Premier mois : celui choisi, sinon le mois en cours.
    const startMonth = (data.startMonth as string | undefined) ?? localMonthKey(new Date(), parseTzOffset(String(body.tzOffset ?? "")));
    const created = await prisma.recurringExpense.create({
      data: {
        name: data.name as string,
        categoryId: data.categoryId as string,
        locationId: data.locationId as string | null,
        amount: data.amount as number,
        method: data.method as "CASH" | "OTHER",
        dayOfMonth: data.dayOfMonth as number,
        supplierId: (data.supplierId as string | null) ?? null,
        payeeName: (data.payeeName as string | null) ?? null,
        note: (data.note as string | null) ?? null,
        startMonth,
        createdById: user.sub,
      },
      include: recurringInclude,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

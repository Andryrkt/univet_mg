import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { parseRecurringInput, recurringInclude } from "@/lib/recurring-input";
import { assertGlobalIsOther } from "@/lib/expense-location";

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const existing = await prisma.recurringExpense.findUnique({ where: { id: params.id }, select: { locationId: true, method: true } });
    if (!existing) throw new ApiError(404, "Dépense récurrente introuvable");
    const data = await parseRecurringInput(await request.json(), true);
    assertGlobalIsOther(
      data.locationId === undefined ? existing.locationId : (data.locationId as string | null),
      data.method === undefined ? existing.method : (data.method as string),
    );
    const updated = await prisma.recurringExpense.update({ where: { id: params.id }, data, include: recurringInclude });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

// Suppression du modèle : les dépenses déjà enregistrées restent (leur lien
// vers le modèle est simplement effacé).
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const deleted = await prisma.recurringExpense.deleteMany({ where: { id: params.id } });
    if (deleted.count === 0) throw new ApiError(404, "Dépense récurrente introuvable");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

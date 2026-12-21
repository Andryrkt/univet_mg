import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saleDetailInclude } from "@/lib/sale-include";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { resolveSaleAnimal } from "@/lib/sale-animal";

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const sale = await prisma.sale.findUnique({
      where: { id: params.id },
      include: saleDetailInclude,
    });
    if (!sale) {
      return NextResponse.json({ error: "Vente introuvable" }, { status: 404 });
    }
    return NextResponse.json(sale);
  } catch (error) {
    return handleApiError(error);
  }
}

// PATCH /api/sales/:id — change l'animal concerné ({ animalId } ou null),
// par exemple s'il a été oublié au moment de la vente.
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const body = await request.json().catch(() => ({}));
    if (!("animalId" in body)) {
      return NextResponse.json({ error: "animalId est requis (null pour aucun animal)" }, { status: 400 });
    }
    const existing = await prisma.sale.findUnique({ where: { id: params.id }, select: { clientId: true, cancelledAt: true } });
    if (!existing) {
      throw new ApiError(404, "Vente introuvable");
    }
    if (existing.cancelledAt) {
      throw new ApiError(400, "Cette vente est annulée");
    }
    const animalId = await resolveSaleAnimal(prisma, existing.clientId, body.animalId);
    const sale = await prisma.sale.update({ where: { id: params.id }, data: { animalId }, include: saleDetailInclude });
    return NextResponse.json(sale);
  } catch (error) {
    return handleApiError(error);
  }
}

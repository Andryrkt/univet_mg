import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saleDetailInclude } from "@/lib/sale-include";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { resolveSaleAnimal } from "@/lib/sale-animal";
import { createCareRecordsForSale, removeEmptyCareRecordsOfSale } from "@/lib/care-records";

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
    const user = await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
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
    const sale = await prisma.$transaction(async (tx) => {
      const updated = await tx.sale.update({ where: { id: params.id }, data: { animalId }, include: saleDetailInclude });
      // Les fiches de soin de la vente suivent l'animal : déplacées vers le
      // nouvel animal (ou créées s'il n'y en avait pas) ; sans animal, les
      // fiches restées vides sont retirées, les fiches complétées restent.
      if (animalId) {
        await tx.careRecord.updateMany({ where: { saleItem: { saleId: params.id } }, data: { animalId } });
        await createCareRecordsForSale(tx, params.id, user.sub);
      } else {
        await removeEmptyCareRecordsOfSale(tx, params.id);
      }
      return updated;
    });
    return NextResponse.json(sale);
  } catch (error) {
    return handleApiError(error);
  }
}

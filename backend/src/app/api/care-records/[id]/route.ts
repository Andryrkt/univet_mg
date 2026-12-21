import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError, ApiError } from "@/lib/api-helpers";
import { careRecordInclude, parseCareRecordInput } from "@/lib/care-records";

// PATCH : compléter ou corriger une fiche (tous les rôles). Une fiche issue
// d'une vente garde son soin : seul le reste se modifie.
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireUser(request);
    const existing = await prisma.careRecord.findUnique({ where: { id: params.id }, select: { saleItemId: true, serviceId: true, title: true } });
    if (!existing) throw new ApiError(404, "Fiche de soin introuvable");
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (existing.saleItemId) delete body.serviceId;
    const data = await parseCareRecordInput(body, true);
    const serviceId = data.serviceId === undefined ? existing.serviceId : data.serviceId;
    const title = data.title === undefined ? existing.title : data.title;
    if (!serviceId && !title) throw new ApiError(400, "Choisissez un soin du catalogue ou indiquez un intitulé (ex. : Contrôle)");
    const record = await prisma.careRecord.update({ where: { id: params.id }, data, include: careRecordInclude });
    return NextResponse.json(record);
  } catch (error) {
    return handleApiError(error);
  }
}

// DELETE : Admin/Modérateur, ou l'auteur de la fiche. Une fiche issue d'une
// vente non annulée ne se supprime pas (le soin a été facturé).
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(request);
    const existing = await prisma.careRecord.findUnique({
      where: { id: params.id },
      select: { createdById: true, saleItem: { select: { sale: { select: { cancelledAt: true } } } } },
    });
    if (!existing) throw new ApiError(404, "Fiche de soin introuvable");
    if (user.role === "SELLER" && existing.createdById !== user.sub) {
      throw new ApiError(403, "Seul l'auteur de la fiche, un Admin ou un Modérateur peut la supprimer");
    }
    if (existing.saleItem && !existing.saleItem.sale.cancelledAt) {
      throw new ApiError(409, "Ce soin a été facturé : annulez ou reprenez la vente plutôt que de supprimer sa fiche");
    }
    await prisma.careRecord.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

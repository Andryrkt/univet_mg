import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { parseServiceInput } from "@/lib/service-input";

// PATCH : nom, catégorie, unité, prix, description, actif (seuls les champs
// présents changent). Le nouveau prix vaut pour les ventes suivantes : les
// ventes passées gardent le leur.
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    if (!(await prisma.service.findUnique({ where: { id: params.id }, select: { id: true } }))) {
      throw new ApiError(404, "Soin introuvable");
    }
    const data = await parseServiceInput(await request.json().catch(() => ({})), params.id);
    const service = await prisma.service.update({ where: { id: params.id }, data });
    return NextResponse.json(service);
  } catch (error) {
    return handleApiError(error);
  }
}

// DELETE : seulement un soin jamais vendu ; sinon, le désactiver garde
// l'historique des ventes.
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const [lines, records] = await Promise.all([
      prisma.saleItem.count({ where: { serviceId: params.id } }),
      prisma.careRecord.count({ where: { serviceId: params.id } }),
    ]);
    if (records > 0 && lines === 0) {
      throw new ApiError(409, `Ce soin figure dans ${records} fiche${records > 1 ? "s" : ""} de soin d'animaux : désactivez-le plutôt que de le supprimer.`);
    }
    if (lines > 0) {
      throw new ApiError(409, `Ce soin figure dans ${lines} ligne${lines > 1 ? "s" : ""} de vente : désactivez-le plutôt que de le supprimer.`);
    }
    const deleted = await prisma.service.deleteMany({ where: { id: params.id } });
    if (deleted.count === 0) throw new ApiError(404, "Soin introuvable");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

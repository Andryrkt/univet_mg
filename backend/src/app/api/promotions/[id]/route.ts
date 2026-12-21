import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { parsePromotionInput, promotionInclude } from "@/lib/promotion-input";

// PATCH /api/promotions/:id — remplace la promotion (produits compris).
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json().catch(() => ({}));
    const promotion = await prisma.$transaction(async (tx) => {
      if (!(await tx.promotion.findUnique({ where: { id: params.id }, select: { id: true } }))) {
        throw new ApiError(404, "Promotion introuvable");
      }
      const input = await parsePromotionInput(tx, body);
      await tx.promotionItem.deleteMany({ where: { promotionId: params.id } });
      return tx.promotion.update({
        where: { id: params.id },
        data: { ...input, items: { create: input.items } },
        include: promotionInclude,
      });
    });
    return NextResponse.json(promotion);
  } catch (error) {
    return handleApiError(error);
  }
}

// Supprimer une promotion ne change pas les ventes déjà faites (le prix et le
// nom de la promotion sont enregistrés sur chaque ligne).
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    await prisma.promotion.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

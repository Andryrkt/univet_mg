import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saleDetailInclude } from "@/lib/sale-include";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { cancelSaleStock } from "@/lib/sale-stock";
import { removeEmptyCareRecordsOfSale } from "@/lib/care-records";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json().catch(() => ({}));

    const sale = await prisma.$transaction(async (tx) => {
      const existing = await tx.sale.findUnique({ where: { id: params.id } });
      if (!existing) {
        throw new ApiError(404, "Vente introuvable");
      }
      if (existing.cancelledAt) {
        throw new ApiError(400, "Cette vente est déjà annulée");
      }

      // Stock remis, retours partiels déjà faits déduits.
      await cancelSaleStock(tx, { saleId: existing.id, userId: user.sub });
      // Fiches de soin restées vides retirées de l'historique de l'animal.
      await removeEmptyCareRecordsOfSale(tx, existing.id);

      return tx.sale.update({
        where: { id: params.id },
        data: {
          cancelledAt: new Date(),
          cancelledById: user.sub,
          cancelReason: body.reason || null,
        },
        include: saleDetailInclude,
      });
    }, { timeout: 15000 });

    return NextResponse.json(sale);
  } catch (error) {
    return handleApiError(error);
  }
}

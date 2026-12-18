import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { parseExpiryDate } from "@/lib/stock-batches";

function formatDate(date: Date | null): string {
  return date ? date.toISOString().slice(0, 10).split("-").reverse().join("/") : "sans date";
}

// Corrige la date de péremption d'un lot (erreur de saisie). Si un autre lot du
// même produit au même emplacement porte déjà la nouvelle date, les deux lots
// sont fusionnés. La correction est tracée dans les mouvements de stock.
export async function PATCH(request: Request, { params }: { params: { id: string; batchId: string } }) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json().catch(() => ({}));
    const expiryDate = parseExpiryDate(body.expiryDate);

    const updated = await prisma.$transaction(async (tx) => {
      const batch = await tx.productBatch.findUnique({ where: { id: params.batchId }, include: { product: true } });
      if (!batch || batch.productId !== params.id) throw new ApiError(404, "Lot introuvable");
      if (!expiryDate && batch.product.expiryRequired) {
        throw new ApiError(400, `La date de péremption est obligatoire pour "${batch.product.name}"`);
      }
      if ((batch.expiryDate?.getTime() ?? null) === (expiryDate?.getTime() ?? null)) {
        throw new ApiError(400, "Le lot porte déjà cette date de péremption");
      }

      const target = await tx.productBatch.findFirst({
        where: { productId: batch.productId, locationId: batch.locationId, expiryDate, id: { not: batch.id } },
      });

      let resultBatchId = batch.id;
      if (target) {
        await tx.productBatch.update({
          where: { id: target.id },
          data: { quantityRemaining: { increment: batch.quantityRemaining } },
        });
        await tx.stockMovement.updateMany({ where: { productBatchId: batch.id }, data: { productBatchId: target.id } });
        await tx.productBatch.delete({ where: { id: batch.id } });
        resultBatchId = target.id;
      } else {
        await tx.productBatch.update({ where: { id: batch.id }, data: { expiryDate } });
      }

      await tx.stockMovement.create({
        data: {
          productId: batch.productId,
          locationId: batch.locationId,
          type: "ADJUSTMENT",
          quantity: 0,
          note: `Date de péremption corrigée : ${formatDate(batch.expiryDate)} → ${formatDate(expiryDate)}${
            target ? " (lot fusionné avec le lot existant)" : ""
          }${body.note ? ` — ${String(body.note)}` : ""}`,
          productBatchId: resultBatchId,
          createdById: user.sub,
        },
      });

      return tx.product.findUnique({
        where: { id: params.id },
        include: {
          category: true,
          unit: true,
          sellUnits: { include: { unit: true } },
          stocks: { include: { location: true } },
          batches: { where: { quantityRemaining: { gt: 0 } }, include: { location: true }, orderBy: { expiryDate: "asc" } },
        },
      });
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { saleDetailInclude } from "@/lib/sale-include";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { requireOpenCashSession } from "@/lib/open-cash-session";
import { WALK_IN_CLIENT_ID } from "@/lib/walk-in-client";
import { loadPricingContext } from "@/lib/sale-pricing";
import { createCareRecordsForSale } from "@/lib/care-records";
import { applySaleStock, buildSaleLines, validateSaleLines, type SaleLineInput } from "@/lib/sale-lines";
import { parseTzOffset } from "@/lib/local-day";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const body = await request.json();
    const items = body.items as SaleLineInput[] | undefined;

    const invalid = validateSaleLines(items);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

    const sale = await prisma.$transaction(async (tx) => {
      const existingSale = await tx.sale.findUnique({ where: { id: params.id } });
      if (!existingSale) {
        throw new ApiError(404, "Vente introuvable");
      }
      if (existingSale.cancelledAt) {
        throw new ApiError(400, "Impossible d'ajouter des lignes à une vente annulée");
      }
      await requireOpenCashSession(tx, existingSale.locationId);

      // Promotions du jour, fidélité du client, plafond de remise du vendeur.
      const pricing = await loadPricingContext(tx, {
        clientId: existingSale.clientId,
        locationId: existingSale.locationId,
        tzOffset: parseTzOffset(body.tzOffset === undefined || body.tzOffset === null ? null : String(body.tzOffset)),
        role: user.role,
      });
      const { lines: saleItemsData, stockUpdates, total: addedAmount } = await buildSaleLines(tx, items as SaleLineInput[], {
        locationId: existingSale.locationId,
        pricing,
      });

      const newTotalAmount = existingSale.totalAmount.add(addedAmount);
      const additionalPaid: Prisma.Decimal =
        body.amountPaid === undefined || body.amountPaid === null
          ? addedAmount
          : new Prisma.Decimal(body.amountPaid);
      if (additionalPaid.lessThan(0) || additionalPaid.greaterThan(addedAmount)) {
        throw new ApiError(400, "Le montant payé pour cet ajout doit être compris entre 0 et le montant ajouté");
      }
      if (existingSale.clientId === WALK_IN_CLIENT_ID && additionalPaid.lessThan(addedAmount)) {
        throw new ApiError(400, "Une vente à crédit ou partiellement payée doit être rattachée à un vrai client, pas au « Client de passage »");
      }
      const newAmountPaid = existingSale.amountPaid.add(additionalPaid);
      const paymentStatus = newAmountPaid.greaterThanOrEqualTo(newTotalAmount)
        ? "PAID"
        : newAmountPaid.greaterThan(0)
          ? "PARTIAL"
          : "UNPAID";

      const method = body.method === "OTHER" ? "OTHER" : "CASH";

      let cashReceived: Prisma.Decimal | undefined;
      if (method === "CASH" && body.cashReceived !== undefined && body.cashReceived !== null) {
        cashReceived = new Prisma.Decimal(body.cashReceived);
        if (cashReceived.lessThan(additionalPaid)) {
          throw new ApiError(400, "Le montant reçu ne peut pas être inférieur au montant payé");
        }
      }

      const updatedSale = await tx.sale.update({
        where: { id: params.id },
        data: {
          totalAmount: newTotalAmount,
          amountPaid: newAmountPaid,
          paymentStatus,
          items: { create: saleItemsData },
          payments: additionalPaid.greaterThan(0)
            ? {
                create: [
                  {
                    amount: additionalPaid,
                    method,
                    cashReceived,
                    note: "Ajout de lignes après validation",
                    createdById: user.sub,
                  },
                ],
              }
            : undefined,
        },
        include: saleDetailInclude,
      });

      await applySaleStock(tx, stockUpdates, { saleId: updatedSale.id, locationId: existingSale.locationId, userId: user.sub });
      // Soins ajoutés pour l'animal de la vente : ajoutés à son historique de soins.
      await createCareRecordsForSale(tx, updatedSale.id, user.sub);

      return updatedSale;
    }, { timeout: 15000 });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

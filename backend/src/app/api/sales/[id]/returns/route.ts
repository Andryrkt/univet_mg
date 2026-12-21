import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { saleDetailInclude } from "@/lib/sale-include";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { requireOpenCashSession } from "@/lib/open-cash-session";
import { returnSaleStock } from "@/lib/sale-stock";

type ReturnLineInput = { saleItemId?: unknown; quantity?: unknown };

// POST /api/sales/:id/returns — retour partiel. Le client rapporte une partie
// des produits : le stock est remis dans les lots d'origine, la ligne et le
// total de la vente baissent, et si le client avait déjà payé plus que le
// nouveau total, le trop-perçu lui est remboursé (paiement négatif, caisse
// ouverte obligatoire). Sinon le retour réduit simplement son reste dû.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json().catch(() => ({}));
    const lines = Array.isArray(body.items) ? (body.items as ReturnLineInput[]) : [];
    const refundMethod = body.refundMethod === "OTHER" ? "OTHER" : "CASH";
    const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim() : null;

    // Quantités par ligne de vente (lignes en double additionnées).
    const requested = new Map<string, number>();
    for (const line of lines) {
      const quantity = Number(line.quantity);
      if (typeof line.saleItemId !== "string" || !Number.isInteger(quantity) || quantity < 0) {
        return NextResponse.json({ error: "Chaque ligne nécessite saleItemId et une quantité entière positive" }, { status: 400 });
      }
      if (quantity > 0) requested.set(line.saleItemId, (requested.get(line.saleItemId) ?? 0) + quantity);
    }
    if (requested.size === 0) {
      return NextResponse.json({ error: "Indiquez au moins une ligne à reprendre" }, { status: 400 });
    }

    const sale = await prisma.$transaction(async (tx) => {
      const existing = await tx.sale.findUnique({
        where: { id: params.id },
        include: { items: { include: { product: { select: { name: true } }, service: { select: { name: true } } } } },
      });
      if (!existing) {
        throw new ApiError(404, "Vente introuvable");
      }
      if (existing.cancelledAt) {
        throw new ApiError(400, "Cette vente est annulée");
      }

      let returnedAmount = new Prisma.Decimal(0);
      const returnLines: { item: (typeof existing.items)[number]; quantity: number; baseQuantity: number; amount: Prisma.Decimal }[] = [];
      for (const [saleItemId, quantity] of requested) {
        const item = existing.items.find((i) => i.id === saleItemId);
        if (!item) {
          throw new ApiError(400, "Ligne de vente introuvable dans cette vente");
        }
        if (quantity > item.quantity) {
          throw new ApiError(400, `« ${item.product?.name ?? item.service?.name ?? "?"} » : ${quantity} demandé(s), ${item.quantity} restant(s) sur la vente`);
        }
        // Unité de vente → unité de stock : baseQuantity / quantity est le
        // facteur de conversion de la ligne (entier).
        const baseQuantity = quantity === item.quantity ? item.baseQuantity : Math.round((item.baseQuantity * quantity) / item.quantity);
        const amount = item.unitPrice.mul(quantity);
        returnedAmount = returnedAmount.add(amount);
        returnLines.push({ item, quantity, baseQuantity, amount });
      }

      const keptQuantity = existing.items.reduce((sum, i) => sum + i.quantity - (requested.get(i.id) ?? 0), 0);
      if (keptQuantity <= 0) {
        throw new ApiError(400, "Le client rapporte tous les produits : annulez la vente plutôt que de faire un retour");
      }

      // Remise de la vente répartie au prorata : les produits rapportés ne sont
      // crédités que de ce que le client a réellement payé pour eux (arrondi à
      // l'ariary), et la remise restante suit les produits gardés.
      const itemsTotal = existing.items.reduce((sum, i) => sum.add(i.subtotal), new Prisma.Decimal(0));
      const discountShare = itemsTotal.greaterThan(0)
        ? Prisma.Decimal.min(existing.discountAmount.mul(returnedAmount).div(itemsTotal).toDecimalPlaces(0), existing.discountAmount)
        : new Prisma.Decimal(0);
      const creditedAmount = returnedAmount.sub(discountShare);
      const newTotal = existing.totalAmount.sub(creditedAmount);
      const refund = Prisma.Decimal.max(existing.amountPaid.sub(newTotal), 0);
      if (refund.greaterThan(0)) {
        await requireOpenCashSession(tx, existing.locationId);
      }
      const newAmountPaid = existing.amountPaid.sub(refund);
      const paymentStatus = newAmountPaid.greaterThanOrEqualTo(newTotal) ? "PAID" : newAmountPaid.greaterThan(0) ? "PARTIAL" : "UNPAID";

      for (const line of returnLines) {
        await tx.saleItem.update({
          where: { id: line.item.id },
          data: {
            quantity: { decrement: line.quantity },
            subtotal: { decrement: line.amount },
            baseQuantity: { decrement: line.baseQuantity },
            returnedQuantity: { increment: line.quantity },
          },
        });
      }

      // Stock remis par produit (plusieurs lignes d'un même produit regroupées).
      // Un soin repris n'a pas de stock : seul le montant est crédité.
      const baseByProduct = new Map<string, { name: string; quantity: number }>();
      for (const line of returnLines) {
        if (!line.item.productId || !line.item.product) continue;
        const entry = baseByProduct.get(line.item.productId) ?? { name: line.item.product.name, quantity: 0 };
        entry.quantity += line.baseQuantity;
        baseByProduct.set(line.item.productId, entry);
      }
      for (const [productId, { name, quantity }] of baseByProduct) {
        if (quantity > 0) {
          await returnSaleStock(tx, { saleId: existing.id, productId, productName: name, quantity, userId: user.sub, note: reason ?? undefined });
        }
      }

      await tx.saleReturn.create({
        data: {
          saleId: existing.id,
          amount: creditedAmount,
          refundAmount: refund,
          refundMethod: refund.greaterThan(0) ? refundMethod : null,
          reason,
          createdById: user.sub,
          items: { create: returnLines.map((l) => ({ saleItemId: l.item.id, quantity: l.quantity, amount: l.amount })) },
        },
      });

      return tx.sale.update({
        where: { id: existing.id },
        data: {
          totalAmount: newTotal,
          discountAmount: existing.discountAmount.sub(discountShare),
          amountPaid: newAmountPaid,
          paymentStatus,
          payments: refund.greaterThan(0)
            ? { create: [{ amount: refund.neg(), method: refundMethod, note: "Remboursement — retour de produits", createdById: user.sub }] }
            : undefined,
        },
        include: saleDetailInclude,
      });
    }, { timeout: 15000 });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

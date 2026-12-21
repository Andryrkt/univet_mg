import type { Prisma, StockMovementType } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";
import { restoreBatch } from "@/lib/stock-batches";

type Tx = Prisma.TransactionClient;

type NetTaken = { productId: string; locationId: string; productBatchId: string | null; quantity: number };

// Ce qu'une vente a sorti du stock et qui n'est pas encore revenu, par
// produit, emplacement et lot (ventes moins retours déjà faits), dans l'ordre
// où les lots ont été pris (FEFO).
async function netTakenBySale(tx: Tx, saleId: string, productId?: string): Promise<NetTaken[]> {
  const movements = await tx.stockMovement.findMany({
    where: { referenceType: "Sale", referenceId: saleId, type: { in: ["SALE", "SALE_RETURN"] }, ...(productId ? { productId } : {}) },
    orderBy: { createdAt: "asc" },
  });
  const byKey = new Map<string, NetTaken>();
  for (const m of movements) {
    const key = `${m.productId}|${m.locationId}|${m.productBatchId ?? ""}`;
    const entry = byKey.get(key) ?? { productId: m.productId, locationId: m.locationId, productBatchId: m.productBatchId, quantity: 0 };
    // SALE est négatif (sortie), SALE_RETURN positif (retour) : -quantity = net sorti.
    entry.quantity -= m.quantity;
    byKey.set(key, entry);
  }
  return Array.from(byKey.values()).filter((e) => e.quantity > 0);
}

async function putBack(tx: Tx, entry: NetTaken, quantity: number, type: StockMovementType, saleId: string, userId: string, note?: string) {
  await tx.productStock.update({
    where: { productId_locationId: { productId: entry.productId, locationId: entry.locationId } },
    data: { quantity: { increment: quantity } },
  });
  if (entry.productBatchId) {
    await restoreBatch(tx, entry.productBatchId, quantity);
  }
  await tx.stockMovement.create({
    data: {
      productId: entry.productId,
      locationId: entry.locationId,
      type,
      quantity,
      referenceType: "Sale",
      referenceId: saleId,
      productBatchId: entry.productBatchId,
      note: note || null,
      createdById: userId,
    },
  });
}

// Retour partiel : remet `quantity` (unité de stock) d'un produit dans les lots
// d'où la vente l'avait sorti, en commençant par le dernier lot pris.
export async function returnSaleStock(
  tx: Tx,
  params: { saleId: string; productId: string; productName: string; quantity: number; userId: string; note?: string }
): Promise<void> {
  const taken = await netTakenBySale(tx, params.saleId, params.productId);
  let left = params.quantity;
  for (const entry of taken.reverse()) {
    if (left <= 0) break;
    const qty = Math.min(left, entry.quantity);
    await putBack(tx, entry, qty, "SALE_RETURN", params.saleId, params.userId, params.note);
    left -= qty;
  }
  if (left > 0) {
    throw new ApiError(409, `Impossible de remettre en stock « ${params.productName} » : la vente n'en a pas sorti autant`);
  }
}

// Annulation : remet tout ce que la vente a sorti et qui n'est pas déjà revenu
// par un retour partiel.
export async function cancelSaleStock(tx: Tx, params: { saleId: string; userId: string }): Promise<void> {
  for (const entry of await netTakenBySale(tx, params.saleId)) {
    await putBack(tx, entry, entry.quantity, "SALE_CANCELLATION", params.saleId, params.userId);
  }
}

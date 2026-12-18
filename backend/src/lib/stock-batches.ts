import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";

type Tx = Prisma.TransactionClient;

// Début du jour courant, au format des dates de péremption enregistrées
// (minuit UTC de la date saisie). Un lot reste vendable le jour de sa date de
// péremption et devient périmé le lendemain.
export function startOfToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

export function isExpired(expiryDate: Date | null): boolean {
  return expiryDate !== null && expiryDate.getTime() < startOfToday().getTime();
}

// Lit une date de péremption envoyée par le client ("AAAA-MM-JJ" ou ISO).
// Retourne null si absente, lève une erreur si invalide.
export function parseExpiryDate(raw: unknown): Date | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") throw new ApiError(400, "Date de péremption invalide");
  const date = new Date(raw.length === 10 ? `${raw}T00:00:00.000Z` : raw);
  if (Number.isNaN(date.getTime())) throw new ApiError(400, "Date de péremption invalide");
  return date;
}

// Quantité d'un produit à un emplacement appartenant à des lots périmés : elle
// reste en stock (jusqu'à son retrait) mais ne peut plus être vendue.
export async function getExpiredQuantity(tx: Tx, productId: string, locationId: string): Promise<number> {
  const result = await tx.productBatch.aggregate({
    where: { productId, locationId, quantityRemaining: { gt: 0 }, expiryDate: { lt: startOfToday() } },
    _sum: { quantityRemaining: true },
  });
  return result._sum.quantityRemaining ?? 0;
}

// Consomme `quantity` unités du stock d'un produit à un emplacement en suivant
// l'ordre FEFO (first-expire-first-out) : les lots dont la péremption est la
// plus proche sont vidés en premier ; les lots sans date connue sont consommés
// en dernier. Avec `excludeExpired` (ventes), les lots périmés sont ignorés.
// Retourne le détail des lots réellement consommés, pour tracer chaque
// mouvement de stock jusqu'à son lot d'origine.
export async function consumeBatchesFefo(
  tx: Tx,
  params: { productId: string; locationId: string; quantity: number; excludeExpired?: boolean }
): Promise<{ productBatchId: string; quantity: number }[]> {
  const { productId, locationId, quantity, excludeExpired = false } = params;
  if (quantity <= 0) return [];

  const batches = await tx.productBatch.findMany({
    where: {
      productId,
      locationId,
      quantityRemaining: { gt: 0 },
      ...(excludeExpired ? { OR: [{ expiryDate: null }, { expiryDate: { gte: startOfToday() } }] } : {}),
    },
  });
  batches.sort((a, b) => {
    const aTime = a.expiryDate ? a.expiryDate.getTime() : Infinity;
    const bTime = b.expiryDate ? b.expiryDate.getTime() : Infinity;
    return aTime - bTime;
  });

  const consumed: { productBatchId: string; quantity: number }[] = [];
  let remaining = quantity;
  for (const batch of batches) {
    if (remaining <= 0) break;
    const take = Math.min(batch.quantityRemaining, remaining);
    if (take <= 0) continue;
    await tx.productBatch.update({
      where: { id: batch.id },
      data: { quantityRemaining: { decrement: take } },
    });
    consumed.push({ productBatchId: batch.id, quantity: take });
    remaining -= take;
  }

  if (remaining > 0) {
    throw new ApiError(
      400,
      excludeExpired
        ? "Stock vendable insuffisant : une partie du stock est périmée et ne peut pas être vendue"
        : "Stock insuffisant (incohérence des lots) — contactez un administrateur"
    );
  }

  return consumed;
}

// Ajoute `quantity` au lot existant du produit/emplacement partageant exactement
// la même date de péremption (y compris "aucune date connue"), ou crée un
// nouveau lot sinon. Retourne l'id du lot concerné.
export async function addToBatch(
  tx: Tx,
  params: { productId: string; locationId: string; expiryDate: Date | null; quantity: number }
): Promise<string> {
  const { productId, locationId, expiryDate, quantity } = params;

  const existing = await tx.productBatch.findFirst({
    where: { productId, locationId, expiryDate },
  });
  if (existing) {
    await tx.productBatch.update({
      where: { id: existing.id },
      data: { quantityRemaining: { increment: quantity } },
    });
    return existing.id;
  }

  const created = await tx.productBatch.create({
    data: { productId, locationId, expiryDate, quantityRemaining: quantity },
  });
  return created.id;
}

// Restitue `quantity` à un lot précis (annulation de vente).
export async function restoreBatch(tx: Tx, productBatchId: string, quantity: number): Promise<void> {
  await tx.productBatch.update({
    where: { id: productBatchId },
    data: { quantityRemaining: { increment: quantity } },
  });
}

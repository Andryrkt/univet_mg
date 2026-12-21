import type { Prisma, PrismaClient } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";
import { addToBatch, consumeBatchesFefo, startOfToday } from "@/lib/stock-batches";

type Db = PrismaClient | Prisma.TransactionClient;

// Catégorie et toutes ses sous-catégories.
export async function categoryWithDescendants(db: Db, rootId: string): Promise<string[]> {
  const all = await db.category.findMany({ select: { id: true, parentId: true } });
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) {
    for (const c of all) if (c.parentId === ids[i]) ids.push(c.id);
  }
  return ids;
}

// Fiche d'inventaire avec, pour chaque ligne, le stock théorique actuel à
// l'emplacement (et la part périmée) : c'est lui qui sert de base à l'écart
// tant que l'inventaire n'est pas validé.
export async function loadInventoryDetail(db: Db, id: string) {
  const inventory = await db.inventory.findUnique({
    where: { id },
    include: {
      location: { select: { id: true, name: true } },
      category: { select: { id: true, name: true, code: true } },
      createdBy: { select: { id: true, name: true } },
      validatedBy: { select: { id: true, name: true } },
      lines: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              isActive: true,
              expiryRequired: true,
              purchasePrice: true,
              unit: { select: { name: true, symbol: true } },
              category: { select: { name: true, code: true } },
            },
          },
        },
      },
    },
  });
  if (!inventory) throw new ApiError(404, "Inventaire introuvable");

  const productIds = inventory.lines.map((l) => l.productId);
  const [stocks, expired] = await Promise.all([
    db.productStock.findMany({ where: { locationId: inventory.locationId, productId: { in: productIds } } }),
    db.productBatch.groupBy({
      by: ["productId"],
      where: {
        locationId: inventory.locationId,
        productId: { in: productIds },
        quantityRemaining: { gt: 0 },
        expiryDate: { lt: startOfToday() },
      },
      _sum: { quantityRemaining: true },
    }),
  ]);
  const stockOf = new Map(stocks.map((s) => [s.productId, s.quantity]));
  const expiredOf = new Map(expired.map((e) => [e.productId, e._sum.quantityRemaining ?? 0]));

  return {
    ...inventory,
    lines: inventory.lines
      .map((l) => ({
        ...l,
        currentQuantity: stockOf.get(l.productId) ?? 0,
        currentExpiredQuantity: expiredOf.get(l.productId) ?? 0,
      }))
      .sort((a, b) => a.product.name.localeCompare(b.product.name, "fr")),
  };
}

// Validation : pour chaque produit compté, écart = compté − stock théorique
// actuel. Un manque est retiré des lots (les plus proches de la péremption,
// périmés compris, en premier) ; un surplus est ajouté au lot de la date
// saisie. Stock théorique, écart et prix d'achat sont figés sur la ligne.
export async function validateInventory(tx: Prisma.TransactionClient, inventoryId: string, userId: string) {
  // Verrou : un seul passage de DRAFT à VALIDATED.
  const switched = await tx.inventory.updateMany({
    where: { id: inventoryId, status: "DRAFT" },
    data: { status: "VALIDATED", validatedAt: new Date(), validatedById: userId },
  });
  if (switched.count === 0) {
    const exists = await tx.inventory.findUnique({ where: { id: inventoryId }, select: { id: true } });
    throw exists ? new ApiError(409, "Cet inventaire n'est plus en cours") : new ApiError(404, "Inventaire introuvable");
  }

  const inventory = await tx.inventory.findUniqueOrThrow({
    where: { id: inventoryId },
    include: { lines: { where: { countedQuantity: { not: null } }, include: { product: true } } },
  });
  if (inventory.lines.length === 0) throw new ApiError(400, "Aucun produit compté : saisissez au moins une quantité");

  const stocks = await tx.productStock.findMany({
    where: { locationId: inventory.locationId, productId: { in: inventory.lines.map((l) => l.productId) } },
  });
  const stockOf = new Map(stocks.map((s) => [s.productId, s.quantity]));

  // Contrôle avant toute écriture : date obligatoire pour un surplus.
  const missingExpiry = inventory.lines.filter(
    (l) => l.product.expiryRequired && !l.expiryDate && (l.countedQuantity ?? 0) > (stockOf.get(l.productId) ?? 0)
  );
  if (missingExpiry.length > 0) {
    throw new ApiError(
      400,
      `Date de péremption obligatoire pour le surplus de : ${missingExpiry.map((l) => l.product.name).join(", ")}`
    );
  }

  const note = `Inventaire du ${inventory.createdAt.toISOString().slice(0, 10).split("-").reverse().join("/")}`;
  let adjusted = 0;
  let surplusValue = 0;
  let shortageValue = 0;

  for (const line of inventory.lines) {
    const counted = line.countedQuantity ?? 0;
    const expected = stockOf.get(line.productId) ?? 0;
    const difference = counted - expected;
    const unitCost = Number(String(line.product.purchasePrice));

    await tx.inventoryLine.update({
      where: { id: line.id },
      data: { expectedQuantity: expected, difference, unitCost: line.product.purchasePrice },
    });
    if (difference === 0) continue;
    adjusted++;

    await tx.productStock.upsert({
      where: { productId_locationId: { productId: line.productId, locationId: inventory.locationId } },
      create: { productId: line.productId, locationId: inventory.locationId, quantity: counted },
      update: { quantity: counted },
    });

    const base = {
      productId: line.productId,
      locationId: inventory.locationId,
      type: "INVENTORY" as const,
      note,
      referenceType: "Inventory",
      referenceId: inventory.id,
      createdById: userId,
    };
    if (difference > 0) {
      surplusValue += difference * unitCost;
      const productBatchId = await addToBatch(tx, {
        productId: line.productId,
        locationId: inventory.locationId,
        expiryDate: line.expiryDate,
        quantity: difference,
      });
      await tx.stockMovement.create({ data: { ...base, quantity: difference, productBatchId } });
    } else {
      shortageValue += -difference * unitCost;
      const consumed = await consumeBatchesFefo(tx, {
        productId: line.productId,
        locationId: inventory.locationId,
        quantity: -difference,
      });
      for (const c of consumed) {
        await tx.stockMovement.create({ data: { ...base, quantity: -c.quantity, productBatchId: c.productBatchId } });
      }
    }
  }

  return { counted: inventory.lines.length, adjusted, surplusValue, shortageValue };
}

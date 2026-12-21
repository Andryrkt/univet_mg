import { Prisma, type SaleDiscountSource } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";
import { consumeBatchesFefo, getExpiredQuantity } from "@/lib/stock-batches";
import { parseManualPercent, priceLine, type PricingContext } from "@/lib/sale-pricing";

type Tx = Prisma.TransactionClient;

// Ligne envoyée par le point de vente : un produit (productId, unité de vente
// éventuelle) ou un soin du catalogue (serviceId). discountPercent : remise
// manuelle sur la ligne (plafonnée pour un vendeur).
export type SaleLineInput = {
  productId?: string;
  serviceId?: string;
  quantity: number;
  sellUnitId?: string;
  discountPercent?: number;
};

export type SaleLineData = {
  productId: string | null;
  serviceId: string | null;
  quantity: number;
  unitLabel: string;
  listUnitPrice: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  discountSource: SaleDiscountSource | null;
  discountLabel: string | null;
  baseQuantity: number;
};

export type StockUpdate = { productId: string; baseQuantity: number };

// Contrôle de forme des lignes : exactement un produit ou un soin, quantité
// entière positive.
export function validateSaleLines(items: SaleLineInput[] | undefined): string | null {
  if (!items?.length) return "Ajoutez au moins un produit ou un soin";
  for (const item of items) {
    const hasProduct = typeof item.productId === "string" && item.productId !== "";
    const hasService = typeof item.serviceId === "string" && item.serviceId !== "";
    if (hasProduct === hasService) return "Chaque ligne doit porter un produit ou un soin (productId ou serviceId)";
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) return "Chaque ligne nécessite une quantité entière positive";
  }
  return null;
}

// Prix et données de chaque ligne (meilleure remise entre promotion, fidélité
// et remise manuelle), et sorties de stock à faire pour les produits. Les
// soins n'ont pas de stock ; les promotions ne portent que sur des produits.
export async function buildSaleLines(
  tx: Tx,
  items: SaleLineInput[],
  params: { locationId: string; pricing: PricingContext },
): Promise<{ lines: SaleLineData[]; stockUpdates: StockUpdate[]; total: Prisma.Decimal }> {
  const lines: SaleLineData[] = [];
  const stockUpdates: StockUpdate[] = [];
  let total = new Prisma.Decimal(0);

  for (const item of items) {
    if (item.serviceId) {
      const service = await tx.service.findUnique({ where: { id: item.serviceId } });
      if (!service || !service.isActive) throw new ApiError(400, `Soin introuvable ou désactivé : ${item.serviceId}`);
      const { unitPrice, discountSource, discountLabel } = priceLine(params.pricing, {
        productId: `service:${service.id}`,
        sellUnitId: null,
        listUnitPrice: service.price,
        manualPercent: parseManualPercent(params.pricing, item.discountPercent, `« ${service.name} »`),
      });
      const subtotal = unitPrice.mul(item.quantity);
      total = total.add(subtotal);
      lines.push({
        productId: null,
        serviceId: service.id,
        quantity: item.quantity,
        unitLabel: service.unitLabel,
        listUnitPrice: service.price,
        unitPrice,
        subtotal,
        discountSource,
        discountLabel,
        baseQuantity: item.quantity,
      });
      continue;
    }

    const productId = item.productId as string;
    const product = await tx.product.findUnique({
      where: { id: productId },
      include: { unit: true, sellUnits: { include: { unit: true } } },
    });
    if (!product || !product.isActive) {
      throw new ApiError(400, `Produit introuvable: ${productId}`);
    }

    let conversionFactor = 1;
    let listUnitPrice = product.sellingPrice;
    let unitLabel = product.unit.symbol ?? product.unit.name;

    if (item.sellUnitId) {
      const sellUnit = product.sellUnits.find((su) => su.id === item.sellUnitId);
      if (!sellUnit) {
        throw new ApiError(400, `Unité de vente invalide pour "${product.name}"`);
      }
      conversionFactor = sellUnit.conversionFactor;
      listUnitPrice = sellUnit.sellingPrice;
      unitLabel = sellUnit.unit.symbol ?? sellUnit.unit.name;
    }

    const baseQuantity = item.quantity * conversionFactor;
    const { unitPrice, discountSource, discountLabel } = priceLine(params.pricing, {
      productId,
      sellUnitId: item.sellUnitId ?? null,
      listUnitPrice,
      manualPercent: parseManualPercent(params.pricing, item.discountPercent, `« ${product.name} »`),
    });

    const stock = await tx.productStock.findUnique({
      where: { productId_locationId: { productId, locationId: params.locationId } },
    });
    // Les lots périmés restent en stock jusqu'à leur retrait mais ne sont pas vendables.
    const expiredQuantity = await getExpiredQuantity(tx, productId, params.locationId);
    const availableQuantity = Math.max((stock?.quantity ?? 0) - expiredQuantity, 0);
    if (availableQuantity < baseQuantity) {
      throw new ApiError(
        400,
        expiredQuantity > 0
          ? `Stock vendable insuffisant pour "${product.name}" (disponible: ${availableQuantity}, périmé non vendable: ${expiredQuantity})`
          : `Stock insuffisant pour "${product.name}" (disponible: ${availableQuantity})`
      );
    }

    const subtotal = unitPrice.mul(item.quantity);
    total = total.add(subtotal);
    lines.push({
      productId,
      serviceId: null,
      quantity: item.quantity,
      unitLabel,
      listUnitPrice,
      unitPrice,
      subtotal,
      discountSource,
      discountLabel,
      baseQuantity,
    });
    stockUpdates.push({ productId, baseQuantity });
  }

  return { lines, stockUpdates, total };
}

// Sorties de stock des produits vendus (lots non périmés, FEFO), avec leurs
// mouvements rattachés à la vente.
export async function applySaleStock(
  tx: Tx,
  stockUpdates: StockUpdate[],
  params: { saleId: string; locationId: string; userId: string },
): Promise<void> {
  for (const update of stockUpdates) {
    await tx.productStock.update({
      where: { productId_locationId: { productId: update.productId, locationId: params.locationId } },
      data: { quantity: { decrement: update.baseQuantity } },
    });

    const consumed = await consumeBatchesFefo(tx, {
      productId: update.productId,
      locationId: params.locationId,
      quantity: update.baseQuantity,
      excludeExpired: true,
    });
    for (const c of consumed) {
      await tx.stockMovement.create({
        data: {
          productId: update.productId,
          locationId: params.locationId,
          type: "SALE",
          quantity: -c.quantity,
          referenceType: "Sale",
          referenceId: params.saleId,
          productBatchId: c.productBatchId,
          createdById: params.userId,
        },
      });
    }
  }
}

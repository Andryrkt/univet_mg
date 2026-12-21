import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import {
  BULK_PRICE_MAX_PRODUCTS,
  computeNewPrice,
  validateBulkPriceOptions,
  type BulkPriceOptions,
} from "@/lib/bulk-price";

// POST /api/products/bulk-price — modifie en une fois le prix de vente ou
// d'achat de plusieurs produits (Admin/Modérateur).
// Corps : { productIds, target: "selling"|"purchase", mode: "percent"|"amount"|"margin",
//           value, rounding, includeSellUnits }
// Les prix sont recalculés ici (l'aperçu du navigateur n'est qu'indicatif) ; les
// produits qu'on ne peut pas modifier sont renvoyés dans `skipped` avec la raison.
export async function POST(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();

    const productIds: unknown = body.productIds;
    if (!Array.isArray(productIds) || productIds.length === 0 || !productIds.every((id) => typeof id === "string")) {
      throw new ApiError(400, "Aucun produit sélectionné");
    }
    const ids = [...new Set(productIds as string[])];
    if (ids.length > BULK_PRICE_MAX_PRODUCTS) {
      throw new ApiError(400, `Au plus ${BULK_PRICE_MAX_PRODUCTS} produits à la fois`);
    }
    const options: BulkPriceOptions = {
      target: body.target,
      mode: body.mode,
      value: Number(body.value),
      rounding: Number(body.rounding),
    };
    const invalid = validateBulkPriceOptions(options);
    if (invalid) throw new ApiError(400, invalid);
    const includeSellUnits = options.target === "selling" && body.includeSellUnits === true;

    const result = await prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: ids } },
        include: { sellUnits: { include: { unit: true } } },
      });
      if (products.length !== ids.length) throw new ApiError(404, "Produit introuvable");

      let updated = 0;
      let sellUnitsUpdated = 0;
      const skipped: { productId: string; name: string; reason: string }[] = [];

      for (const p of products) {
        const purchase = Number(String(p.purchasePrice));
        const old = options.target === "selling" ? Number(String(p.sellingPrice)) : purchase;
        const change = computeNewPrice(old, purchase, 1, options);
        if ("skip" in change) {
          skipped.push({ productId: p.id, name: p.name, reason: change.skip });
        } else {
          await tx.product.update({
            where: { id: p.id },
            data: options.target === "selling" ? { sellingPrice: change.newPrice } : { purchasePrice: change.newPrice },
          });
          updated++;
        }
        if (includeSellUnits) {
          for (const su of p.sellUnits) {
            const suChange = computeNewPrice(Number(String(su.sellingPrice)), purchase * su.conversionFactor, su.conversionFactor, options);
            if ("newPrice" in suChange) {
              await tx.productSellUnit.update({ where: { id: su.id }, data: { sellingPrice: suChange.newPrice } });
              sellUnitsUpdated++;
            } else if (suChange.skip !== "Prix inchangé") {
              skipped.push({ productId: p.id, name: `${p.name} (${su.unit.name})`, reason: suChange.skip });
            }
          }
        }
      }
      return { updated, sellUnitsUpdated, skipped };
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

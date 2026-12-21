import type { Product, Service } from "./types";
import { expiredQuantity } from "./expiry";

// Ligne proposée au point de vente : un produit dans une unité (unité de stock
// ou unité de vente), ou un soin du catalogue (serviceId, sans stock).
export type SellOption = {
  key: string;
  // vide pour un soin
  productId: string;
  // soin du catalogue (pas de stock, pas de promotion)
  serviceId?: string;
  category?: string | null;
  sellUnitId?: string;
  barcode: string | null;
  productName: string;
  unitLabel: string;
  unitPrice: number;
  conversionFactor: number;
  maxQuantity: number;
  // Stock périmé à cet emplacement (dans l'unité de l'option), exclu de maxQuantity.
  expiredQuantity: number;
};

export function buildSellOptions(products: Product[], locationId: string): SellOption[] {
  const options: SellOption[] = [];
  for (const p of products) {
    // Les lots périmés restent en stock jusqu'à leur retrait mais ne sont pas vendables.
    const expired = expiredQuantity(p, locationId);
    const stockAtLocation = Math.max((p.stocks.find((s) => s.locationId === locationId)?.quantity ?? 0) - expired, 0);
    options.push({
      key: `${p.id}:base`,
      productId: p.id,
      barcode: p.barcode,
      productName: p.name,
      unitLabel: p.unit.symbol ?? p.unit.name,
      unitPrice: Number(p.sellingPrice),
      conversionFactor: 1,
      maxQuantity: stockAtLocation,
      expiredQuantity: expired,
    });
    for (const su of p.sellUnits) {
      options.push({
        key: `${p.id}:${su.id}`,
        productId: p.id,
        sellUnitId: su.id,
        barcode: su.barcode,
        productName: p.name,
        unitLabel: su.unit.symbol ?? su.unit.name,
        unitPrice: Number(su.sellingPrice),
        conversionFactor: su.conversionFactor,
        maxQuantity: Math.floor(stockAtLocation / su.conversionFactor),
        expiredQuantity: Math.floor(expired / su.conversionFactor),
      });
    }
  }
  return options;
}

// Quantité maximale proposée pour un soin (pas de stock à contrôler).
const SERVICE_MAX_QUANTITY = 999;

// Soins actifs du catalogue, proposés au point de vente à côté des produits.
export function buildServiceOptions(services: Service[]): SellOption[] {
  return services
    .filter((s) => s.isActive)
    .map((s) => ({
      key: `service:${s.id}`,
      productId: "",
      serviceId: s.id,
      category: s.category,
      barcode: null,
      productName: s.name,
      unitLabel: s.unitLabel,
      unitPrice: Number(s.price),
      conversionFactor: 1,
      maxQuantity: SERVICE_MAX_QUANTITY,
      expiredQuantity: 0,
    }));
}

// Nom affiché d'une ligne de vente : le produit ou le soin.
export function saleLineName(item: { product?: { name: string } | null; service?: { name: string } | null }): string {
  return item.product?.name ?? item.service?.name ?? "—";
}

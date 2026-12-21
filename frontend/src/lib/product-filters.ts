import type { Location, Product } from "./types";
import { expiredQuantity, expiryDay, isExpired, todayIso } from "./expiry";
import { normalizeText } from "./search";
import { computeMargin } from "./margin";
import { productBarcodes } from "./barcode";

// Filtres et tri de la page Produits (liste chargée en entier, côté navigateur).

export type StockState = "" | "out" | "low" | "expired" | "expiring" | "ok";
export type ActiveFilter = "active" | "inactive" | "all";
export type SortKey = "name" | "category" | "purchasePrice" | "sellingPrice" | "margin" | "stock";
export type SortDir = "asc" | "desc";

export type ProductFilters = {
  search: string;
  categoryIds: Set<string> | null; // catégorie choisie et ses sous-catégories
  locationId: string;
  stockState: StockState;
  active: ActiveFilter;
};

// Stock (tous lots) d'un produit, à un emplacement ou au total.
export function stockAt(product: Product, locationId?: string): number {
  return product.stocks.filter((s) => !locationId || s.locationId === locationId).reduce((sum, s) => sum + s.quantity, 0);
}

// Seuil d'alerte : celui de l'emplacement s'il est défini, sinon celui du
// produit (aussi utilisé pour le stock tous emplacements confondus).
export function thresholdAt(product: Product, locationId?: string): number {
  if (!locationId) return product.alertThreshold;
  return product.stocks.find((s) => s.locationId === locationId)?.alertThreshold ?? product.alertThreshold;
}

// Stock vendable : lots périmés déduits (même règle que la vente et le tableau de bord).
export function sellableAt(product: Product, locationId?: string): number {
  return Math.max(0, stockAt(product, locationId) - expiredQuantity(product, locationId));
}

export type LocationStockRow = {
  locationId: string;
  name: string;
  isActive: boolean;
  total: number;
  expired: number;
  sellable: number;
  alertThreshold: number;
  customThreshold: boolean; // seuil propre à l'emplacement
};

// Détail par emplacement : tous les emplacements actifs (même à 0, utile pour
// voir où réapprovisionner), plus les emplacements désactivés qui ont encore du stock.
export function stockByLocation(product: Product, activeLocations: Location[]): LocationStockRow[] {
  const rows = new Map<string, { name: string; isActive: boolean }>();
  for (const l of activeLocations) rows.set(l.id, { name: l.name, isActive: true });
  for (const s of product.stocks) {
    if (!rows.has(s.locationId) && s.quantity !== 0) {
      rows.set(s.locationId, { name: s.location.name, isActive: s.location.isActive });
    }
  }
  return [...rows.entries()]
    .map(([locationId, { name, isActive }]) => {
      const total = stockAt(product, locationId);
      const expired = expiredQuantity(product, locationId);
      const own = product.stocks.find((s) => s.locationId === locationId)?.alertThreshold ?? null;
      return {
        locationId,
        name,
        isActive,
        total,
        expired,
        sellable: Math.max(0, total - expired),
        alertThreshold: own ?? product.alertThreshold,
        customThreshold: own !== null,
      };
    })
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, "fr"));
}

// Quantité dont la péremption tombe dans les `days` prochains jours (lots encore vendables).
export function expiringQuantity(product: Product, days: number, locationId?: string): number {
  const limit = new Date(`${todayIso()}T00:00:00.000Z`);
  limit.setUTCDate(limit.getUTCDate() + days);
  const limitKey = limit.toISOString().slice(0, 10);
  return product.batches
    .filter(
      (b) =>
        (!locationId || b.locationId === locationId) &&
        b.quantityRemaining > 0 &&
        b.expiryDate !== null &&
        !isExpired(b.expiryDate) &&
        expiryDay(b.expiryDate) <= limitKey
    )
    .reduce((sum, b) => sum + b.quantityRemaining, 0);
}

export function matchesStockState(product: Product, state: StockState, locationId: string, expiryAlertDays: number): boolean {
  if (!state) return true;
  const loc = locationId || undefined;
  const sellable = sellableAt(product, loc);
  switch (state) {
    case "out":
      return sellable <= 0;
    case "low":
      return sellable > 0 && sellable <= thresholdAt(product, loc);
    case "expired":
      return expiredQuantity(product, loc) > 0;
    case "expiring":
      return expiringQuantity(product, expiryAlertDays, loc) > 0;
    case "ok":
      return sellable > thresholdAt(product, loc) && expiredQuantity(product, loc) === 0;
  }
}

export function filterProducts(products: Product[], f: ProductFilters, expiryAlertDays: number): Product[] {
  const q = normalizeText(f.search.trim());
  return products.filter((p) => {
    if (f.active === "active" && !p.isActive) return false;
    if (f.active === "inactive" && p.isActive) return false;
    if (f.categoryIds && !f.categoryIds.has(p.categoryId)) return false;
    if (
      q &&
      ![p.name, p.sku ?? "", p.category.name, p.category.code, p.unit.name, ...productBarcodes(p)].some((v) =>
        normalizeText(v).includes(q)
      )
    ) {
      return false;
    }
    return matchesStockState(p, f.stockState, f.locationId, expiryAlertDays);
  });
}

export function sortProducts(products: Product[], key: SortKey, dir: SortDir, locationId: string): Product[] {
  const sign = dir === "asc" ? 1 : -1;
  const value = (p: Product): number | string | null => {
    switch (key) {
      case "name":
        return normalizeText(p.name);
      case "category":
        return normalizeText(p.category.name);
      case "purchasePrice":
        return Number(p.purchasePrice ?? 0);
      case "sellingPrice":
        return Number(p.sellingPrice);
      case "margin":
        return computeMargin(p.sellingPrice, p.purchasePrice)?.percent ?? null;
      case "stock":
        return sellableAt(p, locationId || undefined);
    }
  };
  return [...products].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    // Marge inconnue (prix d'achat manquant) : toujours en fin de liste.
    if (va === null || vb === null) {
      if (va !== vb) return va === null ? 1 : -1;
      return normalizeText(a.name).localeCompare(normalizeText(b.name), "fr");
    }
    const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "fr");
    // À égalité, ordre alphabétique stable.
    return cmp !== 0 ? cmp * sign : normalizeText(a.name).localeCompare(normalizeText(b.name), "fr");
  });
}

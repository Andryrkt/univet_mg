import type { Product } from "./types";
import { expiredQuantity, expiryDay, isExpired, todayIso } from "./expiry";
import { normalizeText } from "./search";

// Filtres et tri de la page Produits (liste chargée en entier, côté navigateur).

export type StockState = "" | "out" | "low" | "expired" | "expiring" | "ok";
export type ActiveFilter = "active" | "inactive" | "all";
export type SortKey = "name" | "category" | "purchasePrice" | "sellingPrice" | "stock";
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

// Stock vendable : lots périmés déduits (même règle que la vente et le tableau de bord).
export function sellableAt(product: Product, locationId?: string): number {
  return Math.max(0, stockAt(product, locationId) - expiredQuantity(product, locationId));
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
      return sellable > 0 && sellable <= product.alertThreshold;
    case "expired":
      return expiredQuantity(product, loc) > 0;
    case "expiring":
      return expiringQuantity(product, expiryAlertDays, loc) > 0;
    case "ok":
      return sellable > product.alertThreshold && expiredQuantity(product, loc) === 0;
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
      ![p.name, p.sku ?? "", p.category.name, p.category.code, p.unit.name].some((v) => normalizeText(v).includes(q))
    ) {
      return false;
    }
    return matchesStockState(p, f.stockState, f.locationId, expiryAlertDays);
  });
}

export function sortProducts(products: Product[], key: SortKey, dir: SortDir, locationId: string): Product[] {
  const sign = dir === "asc" ? 1 : -1;
  const value = (p: Product): number | string => {
    switch (key) {
      case "name":
        return normalizeText(p.name);
      case "category":
        return normalizeText(p.category.name);
      case "purchasePrice":
        return Number(p.purchasePrice ?? 0);
      case "sellingPrice":
        return Number(p.sellingPrice);
      case "stock":
        return stockAt(p, locationId || undefined);
    }
  };
  return [...products].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "fr");
    // À égalité, ordre alphabétique stable.
    return cmp !== 0 ? cmp * sign : normalizeText(a.name).localeCompare(normalizeText(b.name), "fr");
  });
}

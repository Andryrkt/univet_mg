import type { Product } from "./types";

// Les dates de péremption sont enregistrées à minuit UTC du jour saisi : on
// compare uniquement la partie « AAAA-MM-JJ ». Un lot reste vendable le jour de
// sa date de péremption et devient périmé le lendemain (même règle que l'API).

export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function expiryDay(expiryDate: string): string {
  return expiryDate.slice(0, 10);
}

export function isExpired(expiryDate: string | null): boolean {
  return expiryDate !== null && expiryDay(expiryDate) < todayIso();
}

export function formatExpiryDate(expiryDate: string): string {
  return expiryDay(expiryDate).split("-").reverse().join("/");
}

// Quantité périmée (non vendable) d'un produit, à un emplacement ou au total.
export function expiredQuantity(product: Product, locationId?: string): number {
  return product.batches
    .filter((b) => (!locationId || b.locationId === locationId) && isExpired(b.expiryDate))
    .reduce((sum, b) => sum + b.quantityRemaining, 0);
}

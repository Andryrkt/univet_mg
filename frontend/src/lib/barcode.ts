import type { Product } from "./types";

// Code lu par une douchette (elle tape le code puis Entrée) ou saisi : espaces retirés.
export function normalizeBarcode(raw: string): string {
  return raw.replace(/\s+/g, "");
}

export type BarcodeMatch = { product: Product; sellUnitId: string | null };

// Produit (unité de stock) ou unité de vente portant ce code-barres.
export function findByBarcode(products: Product[], raw: string): BarcodeMatch | null {
  const code = normalizeBarcode(raw);
  if (!code) return null;
  for (const p of products) {
    if (p.barcode === code) return { product: p, sellUnitId: null };
    const su = p.sellUnits.find((s) => s.barcode === code);
    if (su) return { product: p, sellUnitId: su.id };
  }
  return null;
}

// Tous les codes-barres d'un produit (unité de stock et unités de vente), pour la recherche.
export function productBarcodes(product: Product): string[] {
  return [product.barcode, ...product.sellUnits.map((s) => s.barcode)].filter((c): c is string => !!c);
}

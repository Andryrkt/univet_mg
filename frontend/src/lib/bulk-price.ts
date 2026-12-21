// Calcul des nouveaux prix d'une modification en masse. Ce fichier existe en
// double : backend/src/lib/bulk-price.ts (fait foi) et
// frontend/src/lib/bulk-price.ts (aperçu) — gardez-les identiques.

export type BulkPriceTarget = "selling" | "purchase";
export type BulkPriceMode = "percent" | "amount" | "margin";

export type BulkPriceOptions = {
  target: BulkPriceTarget;
  mode: BulkPriceMode;
  value: number;
  rounding: number; // pas d'arrondi en Ar : 1, 10, 50 ou 100
};

export const BULK_PRICE_ROUNDINGS = [1, 10, 50, 100];
export const BULK_PRICE_MAX_PRODUCTS = 500;
const MAX_PRICE = 99_999_999; // Decimal(10, 2)

// Message d'erreur si les options sont invalides, sinon null.
export function validateBulkPriceOptions(o: BulkPriceOptions): string | null {
  if (o.target !== "selling" && o.target !== "purchase") return "Prix à modifier invalide";
  if (o.mode !== "percent" && o.mode !== "amount" && o.mode !== "margin") return "Type de modification invalide";
  if (o.mode === "margin" && o.target !== "selling") return "La marge ne s'applique qu'au prix de vente";
  if (!BULK_PRICE_ROUNDINGS.includes(o.rounding)) return "Arrondi invalide";
  if (!Number.isFinite(o.value)) return "Valeur invalide";
  if (o.mode === "percent" && (o.value <= -100 || o.value > 1000 || o.value === 0)) {
    return "Le pourcentage doit être compris entre −99 et 1000, et différent de 0";
  }
  if (o.mode === "amount" && o.value === 0) return "Le montant doit être différent de 0";
  if (o.mode === "margin" && (o.value < 0 || o.value > 95)) return "La marge doit être comprise entre 0 et 95 %";
  return null;
}

export type PriceChange = { newPrice: number } | { skip: string };

// cost : coût d'achat de l'unité concernée (prix d'achat × conversion pour une unité de vente) ;
// factor : conversion de l'unité (1 pour l'unité de stock), pour un ajout en Ar.
export function computeNewPrice(oldPrice: number, cost: number, factor: number, o: BulkPriceOptions): PriceChange {
  // Prix d'achat à 0 = non renseigné : on ne l'invente pas par une hausse.
  if (o.target === "purchase" && !(oldPrice > 0)) return { skip: "Prix d'achat manquant" };
  let raw: number;
  if (o.mode === "percent") raw = oldPrice * (1 + o.value / 100);
  else if (o.mode === "amount") raw = oldPrice + o.value * factor;
  else {
    if (!(cost > 0)) return { skip: "Prix d'achat manquant" };
    raw = cost / (1 - o.value / 100);
  }
  const rounded = Math.round(raw / o.rounding) * o.rounding;
  if (!(rounded > 0)) return { skip: "Le nouveau prix serait nul ou négatif" };
  if (rounded > MAX_PRICE) return { skip: "Le nouveau prix est trop élevé" };
  if (Math.abs(rounded - oldPrice) < 0.005) return { skip: "Prix inchangé" };
  return { newPrice: rounded };
}

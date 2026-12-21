// Aperçu du prix d'une ligne au point de vente, même règle que le serveur
// (lib/sale-pricing.ts) : parmi la promotion du produit, la remise fidélité du
// client et la remise manuelle, seule la plus avantageuse est appliquée, prix
// arrondi à l'ariary. Le serveur recalcule et fait foi.

export type ActivePromotion = {
  productId: string;
  sellUnitId: string | null;
  percent: number | null;
  price: number | null;
  promotionName: string;
  promotionId: string;
  locationId: string | null;
  locationName: string | null;
  endsAt: string; // AAAA-MM-JJ, dernier jour inclus
};

export type DiscountSource = "PROMOTION" | "LOYALTY" | "MANUAL";

export type LinePrice = { unitPrice: number; source: DiscountSource | null; label: string | null };

export function priceLine(
  ctx: { promotions: ActivePromotion[]; loyaltyPercent: number },
  line: { productId: string; sellUnitId: string | null; listUnitPrice: number; manualPercent: number }
): LinePrice {
  const list = line.listUnitPrice;
  const candidates: { amount: number; source: DiscountSource; label: string }[] = [];
  for (const item of ctx.promotions) {
    if (item.productId !== line.productId) continue;
    if (item.percent !== null && (item.sellUnitId === null || item.sellUnitId === line.sellUnitId)) {
      candidates.push({ amount: (list * item.percent) / 100, source: "PROMOTION", label: item.promotionName });
    } else if (item.price !== null && item.sellUnitId === line.sellUnitId && item.price < list) {
      candidates.push({ amount: list - item.price, source: "PROMOTION", label: item.promotionName });
    }
  }
  if (ctx.loyaltyPercent > 0) {
    candidates.push({ amount: (list * ctx.loyaltyPercent) / 100, source: "LOYALTY", label: `Client fidèle ${ctx.loyaltyPercent} %` });
  }
  if (line.manualPercent > 0) {
    candidates.push({ amount: (list * line.manualPercent) / 100, source: "MANUAL", label: `Remise ${line.manualPercent} %` });
  }
  let best: (typeof candidates)[number] | null = null;
  for (const c of candidates) {
    if (c.amount > 0 && (!best || c.amount > best.amount)) best = c;
  }
  if (!best) return { unitPrice: list, source: null, label: null };
  return { unitPrice: Math.max(0, Math.round(list - best.amount)), source: best.source, label: best.label };
}

export const discountSourceLabel: Record<DiscountSource, string> = {
  PROMOTION: "Promo",
  LOYALTY: "Fidélité",
  MANUAL: "Remise",
};

export const discountSourceClass: Record<DiscountSource, string> = {
  PROMOTION: "bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-500/10 dark:text-fuchsia-300",
  LOYALTY: "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300",
  MANUAL: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
};

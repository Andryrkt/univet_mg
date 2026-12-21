import type { Product } from "./types";
import type { ActivePromotion } from "./pricing";
import { formatAmount } from "./format";

// Badge « Promo » de la page Produits : promotions du jour d'un produit,
// limitées à un emplacement si un filtre est choisi (promotions de cet
// emplacement ou de tous les emplacements).

export type ProductPromoLine = {
  promotionId: string;
  promotionName: string;
  offer: string; // « −10 % », « −10 % (boîte) », « 1 500,00 Ar / boîte »
  where: string; // « tous les emplacements » ou nom de l'emplacement
  endsAt: string; // AAAA-MM-JJ
};

export function productPromotions(product: Product, promotions: ActivePromotion[], locationId: string): ProductPromoLine[] {
  const unitName = (sellUnitId: string | null) =>
    sellUnitId === null
      ? product.unit.name
      : (product.sellUnits.find((su) => su.id === sellUnitId)?.unit.name ?? "unité supprimée");
  return promotions
    .filter((p) => p.productId === product.id && (!locationId || p.locationId === null || p.locationId === locationId))
    .map((p) => ({
      promotionId: p.promotionId,
      promotionName: p.promotionName,
      offer:
        p.percent !== null
          ? `−${p.percent.toLocaleString("fr-FR")} %${p.sellUnitId ? ` (${unitName(p.sellUnitId)})` : ""}`
          : `${formatAmount(p.price ?? 0)} Ar / ${unitName(p.sellUnitId)}`,
      where: p.locationName ?? "tous les emplacements",
      endsAt: p.endsAt,
    }));
}

// Texte court du badge : l'offre s'il n'y en a qu'une, sinon le nombre d'offres.
export function promoBadgeText(lines: ProductPromoLine[]): string {
  if (lines.length === 1) return `Promo ${lines[0].offer}`;
  return `Promo ×${lines.length}`;
}

export function formatPromoDay(day: string): string {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}

export function promoTooltip(lines: ProductPromoLine[]): string {
  return lines
    .map((l) => `${l.promotionName} : ${l.offer} — ${l.where}, jusqu'au ${formatPromoDay(l.endsAt)} inclus`)
    .join("\n");
}

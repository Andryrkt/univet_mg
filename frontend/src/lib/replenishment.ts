// Copie de backend/src/lib/replenishment.ts (gardez-les identiques).
// Quantité suggérée pour un réapprovisionnement.
//
// besoin = ventes moyennes par jour × jours à couvrir + seuil d'alerte + 1
// (de quoi tenir la durée choisie en restant au-dessus du seuil) ;
// à commander = besoin − (stock vendable + quantité déjà en commande).
// Un produit sans seuil et sans vente sur la période n'est pas suivi.

export const REPLENISHMENT_SALES_DAYS = [30, 60, 90];
export const REPLENISHMENT_COVER_DAYS = [15, 30, 60, 90];

export type ReplenishmentInput = {
  sellable: number;
  incoming: number;
  sold: number; // vendu sur la période, en unité de stock
  salesDays: number;
  coverDays: number;
  alertThreshold: number;
};

export type ReplenishmentResult = {
  dailySales: number;
  coverage: number | null; // jours de stock (vendable + en commande) au rythme actuel
  suggested: number;
};

export function suggestReplenishment(i: ReplenishmentInput): ReplenishmentResult {
  const dailySales = i.salesDays > 0 ? i.sold / i.salesDays : 0;
  const projected = i.sellable + i.incoming;
  const coverage = dailySales > 0 ? Math.floor(projected / dailySales) : null;
  if (dailySales === 0 && i.alertThreshold <= 0) return { dailySales, coverage, suggested: 0 };
  const need = Math.ceil(dailySales * i.coverDays) + i.alertThreshold + 1;
  return { dailySales, coverage, suggested: Math.max(0, need - projected) };
}

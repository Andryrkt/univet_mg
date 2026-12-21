// Marge d'un produit : prix de vente − coût d'achat, et part du prix de vente
// qu'elle représente (taux de marque). Un prix d'achat à 0 est considéré comme
// non renseigné (même règle que le bénéfice du tableau de bord).

export type Margin = { amount: number; percent: number };

export function computeMargin(sellingPrice: number | string, purchaseCost: number | string | null | undefined): Margin | null {
  const selling = Number(sellingPrice);
  const cost = Number(purchaseCost ?? 0);
  if (!Number.isFinite(selling) || !Number.isFinite(cost) || cost <= 0 || selling <= 0) return null;
  const amount = Math.round((selling - cost) * 100) / 100;
  return { amount, percent: (amount / selling) * 100 };
}

// Marge d'une unité de vente (ex. la boîte de 10) : son coût = prix d'achat × conversion.
export function sellUnitMargin(
  sellingPrice: number | string,
  purchasePrice: number | string | null | undefined,
  conversionFactor: number | string
): Margin | null {
  const factor = Number(conversionFactor);
  if (!Number.isFinite(factor) || factor <= 0) return null;
  return computeMargin(sellingPrice, Number(purchasePrice ?? 0) * factor);
}

export function formatPercent(value: number): string {
  return `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
}

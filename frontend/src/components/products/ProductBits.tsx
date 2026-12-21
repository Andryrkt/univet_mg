import { Link } from "react-router-dom";
import { formatAmount } from "../../lib/format";
import { discountSourceClass } from "../../lib/pricing";
import { formatPercent, type Margin } from "../../lib/margin";
import { promoBadgeText, promoTooltip, type ProductPromoLine } from "../../lib/product-promos";
import type { LocationStockRow } from "../../lib/product-filters";

// Petits composants partagés par la liste des produits et la fiche produit.

// Badge « Promo » : détail des offres au survol ; lien vers Promotions pour Admin/Modérateur.
export function PromoBadge({ lines, linkToPromotions, className: extra = "ml-2" }: { lines: ProductPromoLine[]; linkToPromotions: boolean; className?: string }) {
  if (lines.length === 0) return null;
  const className = `${extra} whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${discountSourceClass.PROMOTION}`;
  const title = promoTooltip(lines);
  return linkToPromotions ? (
    <Link data-tour="promo-badge" to="/promotions" title={title} className={`${className} hover:underline`}>
      {promoBadgeText(lines)}
    </Link>
  ) : (
    <span data-tour="promo-badge" title={title} className={className}>
      {promoBadgeText(lines)}
    </span>
  );
}

// Marge en Ar et en % ; rouge si nulle ou négative, ambre si le prix d'achat manque.
export function MarginValue({ margin }: { margin: Margin | null }) {
  if (!margin) {
    return (
      <span className="text-amber-600 dark:text-amber-400" title="Prix d'achat non renseigné : marge inconnue">
        Prix d'achat ?
      </span>
    );
  }
  const bad = margin.amount <= 0;
  return (
    <span className={bad ? "font-medium text-red-600 dark:text-red-400" : "text-slate-700 dark:text-slate-300"} title={bad ? "Vendu à perte ou sans marge" : undefined}>
      {formatAmount(margin.amount)} <span className="text-xs text-slate-400 dark:text-slate-500">({formatPercent(margin.percent)})</span>
    </span>
  );
}

export function LocationStockTable({
  rows,
  highlightLocationId,
  onAdjust,
}: {
  rows: LocationStockRow[];
  highlightLocationId: string;
  onAdjust?: (locationId: string) => void;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate-400 dark:text-slate-500">Aucun emplacement actif.</p>;
  }
  return (
    <table className="w-full max-w-2xl text-xs sm:text-sm">
      <thead>
        <tr className="text-slate-500 dark:text-slate-400">
          <th className="py-1 pr-4 text-left font-medium">Emplacement</th>
          <th className="py-1 pr-4 text-right font-medium">Vendable</th>
          <th className="py-1 pr-4 text-right font-medium">Périmé</th>
          <th className="py-1 pr-4 text-right font-medium">En stock</th>
          <th className="py-1 pr-4 text-right font-medium">Seuil</th>
          {onAdjust && <th className="py-1" />}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.locationId}
            className={`border-t border-slate-200 dark:border-slate-800 ${
              r.locationId === highlightLocationId ? "font-semibold" : ""
            } ${!r.isActive ? "text-slate-400 dark:text-slate-500" : "text-slate-700 dark:text-slate-300"}`}
          >
            <td className="py-1 pr-4">
              {r.name}
              {!r.isActive && <span className="ml-1 text-xs">(désactivé)</span>}
            </td>
            <td
              className={`py-1 pr-4 text-right ${
                r.isActive && r.sellable <= r.alertThreshold ? "text-red-600 dark:text-red-400" : ""
              }`}
            >
              {r.sellable}
            </td>
            <td className={`py-1 pr-4 text-right ${r.expired > 0 ? "text-red-600 dark:text-red-400" : "text-slate-400 dark:text-slate-500"}`}>
              {r.expired}
            </td>
            <td className="py-1 pr-4 text-right">{r.total}</td>
            <td
              className="py-1 pr-4 text-right"
              title={r.customThreshold ? "Seuil propre à cet emplacement" : "Seuil du produit"}
            >
              {r.alertThreshold}
              {!r.customThreshold && <span className="ml-1 text-xs text-slate-400 dark:text-slate-500">(produit)</span>}
            </td>
            {onAdjust && (
              <td className="py-1 text-right">
                {r.isActive && (
                  <button
                    type="button"
                    onClick={() => onAdjust(r.locationId)}
                    className="text-xs text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    Ajuster
                  </button>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

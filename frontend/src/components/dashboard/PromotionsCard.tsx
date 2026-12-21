import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { formatAmount } from "../../lib/format";
import { useAuth } from "../../context/AuthContext";
import { TagIcon } from "../ui/icons";

type DashboardPromotion = {
  id: string;
  name: string;
  status: "active" | "upcoming" | "ended";
  startsAt: string;
  endsAt: string;
  daysLeft: number;
  daysUntil: number;
  location: { id: string; name: string } | null;
  productCount: number;
  products: { productId: string; name: string; unit: string | null; percent: number | null; price: number | null }[];
  stats: { salesCount: number; revenue: number; discount: number };
};

type PromotionsData = { today: string; active: DashboardPromotion[]; upcoming: DashboardPromotion[]; ended: DashboardPromotion[] };

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

// « 31 déc. » : les dates de promotion sont des jours (minuit UTC).
function dayLabel(key: string): string {
  return new Date(`${key}T00:00:00.000Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
}

function offerLabel(p: DashboardPromotion["products"][number]): string {
  if (p.percent !== null) return `−${formatAmount(p.percent)} %`;
  if (p.price !== null) return `${formatAmount(p.price)} Ar${p.unit ? ` / ${p.unit}` : ""}`;
  return "";
}

function remainingText(p: DashboardPromotion): { text: string; urgent: boolean } {
  if (p.daysLeft <= 1) return { text: "dernier jour", urgent: true };
  return { text: `encore ${p.daysLeft} jours`, urgent: p.daysLeft <= 3 };
}

function StatsText({ stats }: { stats: DashboardPromotion["stats"] }) {
  if (stats.salesCount === 0) return <span className="text-slate-400 dark:text-slate-500">aucune vente au prix promo pour l'instant</span>;
  return (
    <span>
      {plural(stats.salesCount, "vente")} · <span className="font-medium text-slate-900 dark:text-slate-100">{formatAmount(stats.revenue)} Ar</span> vendus
      au prix promo · {formatAmount(stats.discount)} Ar de remise accordée
    </span>
  );
}

// Carte du tableau de bord : promotions en cours (produits, fin, ventes au
// prix promo depuis le début), à venir et terminées récemment, pour
// l'emplacement filtré (les promotions « partout » sont toujours affichées).
export function PromotionsCard({ locationId }: { locationId: string }) {
  const { user } = useAuth();
  const isManager = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [data, setData] = useState<PromotionsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const params = new URLSearchParams({ tzOffset: String(new Date().getTimezoneOffset()) });
    if (locationId) params.set("locationId", locationId);
    api
      .get<PromotionsData>(`/dashboard/promotions?${params.toString()}`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erreur de chargement");
      });
    return () => {
      cancelled = true;
    };
  }, [locationId]);

  const empty = data && data.active.length === 0 && data.upcoming.length === 0 && data.ended.length === 0;

  return (
    <div data-tour="dashboard-promotions" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
          <TagIcon className="h-5 w-5 text-slate-400 dark:text-slate-500" />
          Promotions
          {data && data.active.length > 0 && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {data.active.length} en cours
            </span>
          )}
        </h2>
        {isManager && (
          <Link to="/promotions" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
            Gérer les promotions →
          </Link>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>}
      {empty && (
        <p className="text-sm text-slate-400 dark:text-slate-500">
          Aucune promotion en cours ni prévue dans les 14 prochains jours.
          {isManager && (
            <>
              {" "}
              <Link to="/promotions" className="text-slate-600 underline hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100">
                Créer une promotion
              </Link>
            </>
          )}
        </p>
      )}

      {data && data.active.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.active.map((p) => {
            const remaining = remainingText(p);
            return (
              <li key={p.id} className="py-3 first:pt-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {p.name}
                    <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">{p.location ? p.location.name : "Tous les emplacements"}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    jusqu'au {dayLabel(p.endsAt)} ·{" "}
                    <span className={remaining.urgent ? "font-medium text-amber-700 dark:text-amber-300" : ""}>{remaining.text}</span>
                  </p>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {p.products.map((item, i) => (
                    <span
                      key={`${item.productId}-${i}`}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {item.name} <span className="font-medium text-emerald-700 dark:text-emerald-300">{offerLabel(item)}</span>
                    </span>
                  ))}
                  {p.productCount > p.products.length && (
                    <span className="px-1 py-0.5 text-xs text-slate-500 dark:text-slate-400">+ {plural(p.productCount - p.products.length, "autre produit")}</span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                  Depuis le {dayLabel(p.startsAt)} : <StatsText stats={p.stats} />
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {data && (data.upcoming.length > 0 || data.ended.length > 0) && (
        <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${data.active.length > 0 ? "mt-3 border-t border-slate-100 pt-3 dark:border-slate-800" : ""}`}>
          {data.upcoming.length > 0 && (
            <div>
              <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">À venir</h3>
              <ul className="space-y-1 text-sm">
                {data.upcoming.map((p) => (
                  <li key={p.id} className="text-slate-700 dark:text-slate-300">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {" "}
                      — {p.daysUntil <= 1 ? "demain" : `le ${dayLabel(p.startsAt)} (dans ${p.daysUntil} jours)`} · {plural(p.productCount, "produit")}
                      {p.location ? ` · ${p.location.name}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.ended.length > 0 && (
            <div>
              <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Terminées récemment</h3>
              <ul className="space-y-1 text-sm">
                {data.ended.map((p) => (
                  <li key={p.id} className="text-slate-700 dark:text-slate-300">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {" "}
                      — le {dayLabel(p.endsAt)} · {plural(p.stats.salesCount, "vente")}
                      {p.stats.revenue > 0 ? ` · ${formatAmount(p.stats.revenue)} Ar` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

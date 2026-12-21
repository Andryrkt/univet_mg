import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { formatAmount } from "../../lib/format";

type TopProductsData = {
  days: number;
  totalRevenue: number;
  products: { productId: string; name: string; unit: string; revenue: number; quantity: number; salesCount: number }[];
};

const PERIODS = [7, 30] as const;

// Classement des produits par chiffre d'affaires : une barre horizontale par
// produit (longueur proportionnelle au meilleur), montant au bout de la barre.
export function TopProducts({ locationId }: { locationId: string }) {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7);
  const [data, setData] = useState<TopProductsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const params = new URLSearchParams({ days: String(days), tzOffset: String(new Date().getTimezoneOffset()) });
    if (locationId) params.set("locationId", locationId);
    api
      .get<TopProductsData>(`/dashboard/top-products?${params.toString()}`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erreur de chargement");
      });
    return () => {
      cancelled = true;
    };
  }, [days, locationId]);

  const best = data?.products[0]?.revenue ?? 0;

  return (
    <div data-tour="dashboard-top-products" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">Produits les plus vendus</h2>
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="Période">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setDays(p)}
              aria-pressed={days === p}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                days === p
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {p} jours
            </button>
          ))}
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>}

      {data && data.products.length === 0 && (
        <p className="text-sm text-slate-400 dark:text-slate-500">Aucune vente sur les {data.days} derniers jours.</p>
      )}

      {data && data.products.length > 0 && (
        <ol className="space-y-3">
          {data.products.map((p, index) => {
            const share = data.totalRevenue > 0 ? (p.revenue / data.totalRevenue) * 100 : 0;
            const widthPct = best > 0 ? Math.max(2, (p.revenue / best) * 100) : 0;
            return (
              <li key={p.productId} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-slate-700 dark:text-slate-300">
                    <span className="mr-1.5 text-slate-400 dark:text-slate-500">{index + 1}.</span>
                    {p.name}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-2 flex-1">
                    <div
                      className="h-2 rounded-r bg-[#257de0] dark:bg-[#338ced]"
                      style={{ width: `${widthPct}%` }}
                      role="img"
                      aria-label={`${p.name} : ${formatAmount(p.revenue)} Ar`}
                    />
                  </div>
                  <span className="shrink-0 font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {formatAmount(p.revenue)} Ar
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {p.quantity.toLocaleString("fr-FR")} {p.unit} · {p.salesCount} vente{p.salesCount > 1 ? "s" : ""} ·{" "}
                  {share.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} % du chiffre d'affaires
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

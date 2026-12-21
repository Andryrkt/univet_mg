import { useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "../lib/api";
import { formatAmount } from "../lib/format";
import { formatExpiryDate } from "../lib/expiry";

function StatCard({ label, value, children }: { label: string; value: string | number; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
      {children && <div className="mt-1 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">{children}</div>}
    </div>
  );
}

type DashboardData = {
  today: {
    salesCount: number;
    revenue: number;
    collected: { total: number; cash: number; other: number; onCancelledSales: number };
    expenses: number;
  };
  activeProductsCount: number;
  lowStock: {
    productId: string;
    productName: string;
    locationName: string | null;
    quantity: number;
    expiredQuantity: number;
    alertThreshold: number;
  }[];
  expiring: {
    batchId: string;
    productId: string;
    productName: string;
    locationName: string;
    quantity: number;
    expiryDate: string;
    daysLeft: number;
  }[];
  slowMoving: { productId: string; productName: string; lastSaleDate: string | null }[];
  settings: { expiryAlertDays: number; slowMovingDays: number };
};

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Le serveur calcule « aujourd'hui » selon le fuseau horaire du navigateur.
    api
      .get<DashboardData>(`/dashboard?tzOffset=${new Date().getTimezoneOffset()}`)
      .then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"));
  }, []);

  if (error) return <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>;
  if (!data) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  const { today, lowStock, expiring, slowMoving, settings } = data;

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Tableau de bord</h1>

      <div data-tour="dashboard-stats" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Ventes aujourd'hui" value={today.salesCount}>
          <p>Ventes annulées non comptées</p>
        </StatCard>
        <StatCard label="Chiffre d'affaires du jour" value={`${formatAmount(today.revenue)} Ar`}>
          <p>Montant total des ventes, payées ou non</p>
        </StatCard>
        <StatCard label="Encaissé aujourd'hui" value={`${formatAmount(today.collected.total)} Ar`}>
          <p>
            Espèces {formatAmount(today.collected.cash)} Ar · Autre {formatAmount(today.collected.other)} Ar
          </p>
          {today.collected.onCancelledSales > 0 && (
            <p className="font-medium text-amber-600 dark:text-amber-400">
              dont {formatAmount(today.collected.onCancelledSales)} Ar sur des ventes annulées — à rembourser
            </p>
          )}
        </StatCard>
        <StatCard label="Dépenses du jour" value={`${formatAmount(today.expenses)} Ar`} />
        <StatCard label="Produits actifs" value={data.activeProductsCount} />
      </div>

      <div data-tour="dashboard-low-stock" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h2 className="mb-3 font-semibold text-slate-900 dark:text-slate-100">Alertes de stock bas</h2>
        {lowStock.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">Aucune alerte, tous les stocks vendables sont au-dessus du seuil.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {lowStock.map((a) => (
              <li key={`${a.productId}-${a.locationName ?? "aucun"}`} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-700 dark:text-slate-300">
                  {a.productName}{" "}
                  <span className="text-slate-400 dark:text-slate-500">— {a.locationName ?? "jamais entré en stock"}</span>
                  {a.expiredQuantity > 0 && (
                    <span className="text-red-500 dark:text-red-400"> · {a.expiredQuantity} périmé(s) non compté(s)</span>
                  )}
                </span>
                <span className="font-medium text-red-600 dark:text-red-400">
                  {a.quantity} / seuil {a.alertThreshold}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div data-tour="dashboard-expiring" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h2 className="mb-3 font-semibold text-slate-900 dark:text-slate-100">Produits qui périment bientôt</h2>
        {expiring.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">
            Aucun lot ne périme dans les {settings.expiryAlertDays} prochains jours.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {expiring.map((b) => (
              <li key={b.batchId} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-700 dark:text-slate-300">
                  {b.productName} <span className="text-slate-400 dark:text-slate-500">— {b.locationName}</span>
                  <span className="text-slate-400 dark:text-slate-500"> · {b.quantity} unité(s)</span>
                </span>
                <span className={`font-medium ${b.daysLeft < 0 ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}>
                  {formatExpiryDate(b.expiryDate)}
                  {" — "}
                  {b.daysLeft < 0 ? `périmé depuis ${Math.abs(b.daysLeft)} j` : `dans ${b.daysLeft} j`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div data-tour="dashboard-slow" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h2 className="mb-3 font-semibold text-slate-900 dark:text-slate-100">Produits peu vendus</h2>
        {slowMoving.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">
            Tous les produits actifs se sont vendus au moins une fois dans les {settings.slowMovingDays} derniers jours.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {slowMoving.map((p) => (
              <li key={p.productId} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-700 dark:text-slate-300">{p.productName}</span>
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  {p.lastSaleDate ? `Dernière vente le ${new Date(p.lastSaleDate).toLocaleDateString()}` : "Jamais vendu"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

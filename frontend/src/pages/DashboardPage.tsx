import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { formatAmount } from "../lib/format";
import { formatExpiryDate } from "../lib/expiry";
import type { Location } from "../lib/types";
import { SalesTrendChart } from "../components/dashboard/SalesTrendChart";
import { TopProducts } from "../components/dashboard/TopProducts";
import { ExpensesMonthCard } from "../components/dashboard/ExpensesMonthCard";
import { BudgetAlert } from "../components/dashboard/BudgetAlert";
import { RecurringDueAlert } from "../components/dashboard/RecurringDueAlert";
import { PromotionsCard } from "../components/dashboard/PromotionsCard";

function StatCard({
  label,
  value,
  valueClassName = "text-slate-900 dark:text-slate-100",
  children,
}: {
  label: string;
  value: string | number;
  valueClassName?: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${valueClassName}`}>{value}</p>
      {children && <div className="mt-1 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">{children}</div>}
    </div>
  );
}

type SummaryPeriod = "today" | "7d" | "month";

const PERIOD_OPTIONS: { value: SummaryPeriod; label: string; suffix: string }[] = [
  { value: "today", label: "Aujourd'hui", suffix: "aujourd'hui" },
  { value: "7d", label: "7 jours", suffix: "sur 7 jours" },
  { value: "month", label: "Ce mois", suffix: "ce mois-ci" },
];

type DashboardData = {
  summary: {
    period: SummaryPeriod;
    from: string;
    salesCount: number;
    revenue: number;
    collected: { total: number; cash: number; other: number; onCancelledSales: number };
    expenses: number;
    // Absent (null) pour un vendeur : repose sur le prix d'achat.
    profit: {
      revenue: number;
      costOfGoods: number;
      grossMargin: number;
      expenses: number;
      net: number;
      productsWithoutCost: number;
    } | null;
  };
  activeProductsCount: number;
  cashRegisters: (
    | {
        locationId: string;
        locationName: string;
        open: true;
        openedAt: string;
        openedBy: string;
        openingAmount: number;
        cashCollected: number;
        cashExpenses: number;
        expectedCash: number;
        otherCollected: number;
      }
    | { locationId: string; locationName: string; open: false; lastClosedAt: string | null; lastDifference: number | null }
  )[];
  // Admin/Modérateur seulement (null pour un vendeur).
  pendingExpenses: { count: number; amount: number } | null;
  receivables: {
    total: number;
    salesCount: number;
    clientsCount: number;
    oldest: { saleId: string; createdAt: string; clientName: string; locationName: string; remaining: number }[];
  };
  lowStock: {
    productId: string;
    productName: string;
    locationId: string | null;
    locationName: string | null;
    quantity: number;
    expiredQuantity: number;
    alertThreshold: number;
  }[];
  expiring: {
    batchId: string;
    productId: string;
    productName: string;
    locationId: string;
    locationName: string;
    quantity: number;
    expiryDate: string;
    daysLeft: number;
  }[];
  slowMoving: { productId: string; productName: string; lastSaleDate: string | null }[];
  settings: { expiryAlertDays: number; slowMovingDays: number };
};

const alertRowClass =
  "-mx-2 flex items-center justify-between gap-3 rounded px-2 py-2 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50";

// Lien vers la page Produits : met le produit en évidence et, si `locationId`
// est donné, ouvre « Ajuster le stock » à cet emplacement (Admin/Modérateur).
function productLink(productId: string, locationId?: string | null): string {
  const params = new URLSearchParams({ produit: productId });
  if (locationId !== undefined) {
    params.set("ajuster", "1");
    if (locationId) params.set("emplacement", locationId);
  }
  return `/produits?${params.toString()}`;
}

const LOCATION_STORAGE_KEY = "univet-dashboard-location";
const PERIOD_STORAGE_KEY = "univet-dashboard-period";

function readStoredPeriod(): SummaryPeriod {
  const stored = localStorage.getItem(PERIOD_STORAGE_KEY);
  return PERIOD_OPTIONS.some((o) => o.value === stored) ? (stored as SummaryPeriod) : "today";
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  // Emplacement filtré ("" = tous), mémorisé dans le navigateur.
  const [locationId, setLocationId] = useState(() => localStorage.getItem(LOCATION_STORAGE_KEY) ?? "");
  // Période des chiffres de synthèse, mémorisée dans le navigateur.
  const [period, setPeriod] = useState<SummaryPeriod>(readStoredPeriod);

  useEffect(() => {
    api
      .get<Location[]>("/locations")
      .then((all) => {
        const active = all.filter((l) => l.isActive);
        setLocations(active);
        // Emplacement mémorisé supprimé ou désactivé depuis : retour à « Tous ».
        setLocationId((current) => (current && !active.some((l) => l.id === current) ? "" : current));
      })
      .catch(() => setLocations([]));
  }, []);

  useEffect(() => {
    if (locationId) localStorage.setItem(LOCATION_STORAGE_KEY, locationId);
    else localStorage.removeItem(LOCATION_STORAGE_KEY);
    localStorage.setItem(PERIOD_STORAGE_KEY, period);
    let cancelled = false;
    // Le serveur calcule « aujourd'hui » selon le fuseau horaire du navigateur.
    const params = new URLSearchParams({ tzOffset: String(new Date().getTimezoneOffset()), period });
    if (locationId) params.set("locationId", locationId);
    api
      .get<DashboardData>(`/dashboard?${params.toString()}`)
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erreur de chargement");
      });
    return () => {
      cancelled = true;
    };
  }, [locationId, period]);

  if (error) return <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>;
  if (!data) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  const { summary, lowStock, expiring, slowMoving, settings, cashRegisters, receivables } = data;
  const now = Date.now();
  const suffix = PERIOD_OPTIONS.find((o) => o.value === summary.period)?.suffix ?? "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Tableau de bord</h1>
        <label data-tour="dashboard-location" className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          Emplacement
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">Tous les emplacements</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div data-tour="dashboard-period" className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="Période des chiffres">
          {PERIOD_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setPeriod(o.value)}
              aria-pressed={period === o.value}
              className={`rounded-md px-3 py-1 text-sm font-medium transition ${
                period === o.value
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        {summary.period !== "today" && (
          <span className="text-xs text-slate-400 dark:text-slate-500">
            du {new Date(summary.from).toLocaleDateString()} à aujourd'hui
          </span>
        )}
      </div>

      <RecurringDueAlert />

      {data.pendingExpenses && data.pendingExpenses.count > 0 && (
        <div
          data-tour="dashboard-pending-expenses"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <span>
            {data.pendingExpenses.count} dépense{data.pendingExpenses.count > 1 ? "s" : ""} de vendeur à valider (
            {formatAmount(data.pendingExpenses.amount)} Ar), non comptée{data.pendingExpenses.count > 1 ? "s" : ""} tant qu'elle
            {data.pendingExpenses.count > 1 ? "s ne sont pas validées" : " n'est pas validée"}.
          </span>
          <Link
            to="/depenses?statut=pending"
            className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
          >
            Valider
          </Link>
        </div>
      )}

      <div data-tour="dashboard-stats" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label={`Ventes ${suffix}`} value={summary.salesCount}>
          <p>Ventes annulées non comptées</p>
        </StatCard>
        <StatCard label={`Chiffre d'affaires ${suffix}`} value={`${formatAmount(summary.revenue)} Ar`}>
          <p>Montant total des ventes, payées ou non</p>
        </StatCard>
        <StatCard label={`Encaissé ${suffix}`} value={`${formatAmount(summary.collected.total)} Ar`}>
          <p>
            Espèces {formatAmount(summary.collected.cash)} Ar · Autre {formatAmount(summary.collected.other)} Ar
          </p>
          {summary.collected.onCancelledSales > 0 && (
            <p className="font-medium text-amber-600 dark:text-amber-400">
              dont {formatAmount(summary.collected.onCancelledSales)} Ar sur des ventes annulées — à rembourser
            </p>
          )}
        </StatCard>
        <StatCard label={`Dépenses ${suffix}`} value={`${formatAmount(summary.expenses)} Ar`} />
        {summary.profit && (
          <StatCard
            label={`Bénéfice ${suffix}`}
            value={`${formatAmount(summary.profit.net)} Ar`}
            valueClassName={summary.profit.net < 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}
          >
            <p>
              Ventes {formatAmount(summary.profit.revenue)} Ar − coût d'achat {formatAmount(summary.profit.costOfGoods)} Ar −
              dépenses {formatAmount(summary.profit.expenses)} Ar
            </p>
            <p>Coût calculé au prix d'achat actuel des produits</p>
            {summary.profit.productsWithoutCost > 0 && (
              <p className="font-medium text-amber-600 dark:text-amber-400">
                {summary.profit.productsWithoutCost} produit{summary.profit.productsWithoutCost > 1 ? "s" : ""} vendu
                {summary.profit.productsWithoutCost > 1 ? "s" : ""} sans prix d'achat : bénéfice surestimé
              </p>
            )}
          </StatCard>
        )}
        <StatCard label="Produits actifs" value={data.activeProductsCount} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <SalesTrendChart locationId={locationId} />
        </div>
        <TopProducts locationId={locationId} />
      </div>

      <PromotionsCard locationId={locationId} />

      <BudgetAlert />

      <ExpensesMonthCard locationId={locationId} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div data-tour="dashboard-cash" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100">État des caisses</h2>
            <Link to="/caisse" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
              Gérer la caisse →
            </Link>
          </div>
          {cashRegisters.length === 0 ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">Aucun emplacement actif.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {cashRegisters.map((c) => (
                <li key={c.locationId} className="py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{c.locationName}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        c.open
                          ? "bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-400"
                          : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400"
                      }`}
                    >
                      {c.open ? "Ouverte" : "Fermée"}
                    </span>
                  </div>
                  {c.open ? (
                    <div className="mt-1 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <p>
                        Ouverte à {new Date(c.openedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        {new Date(c.openedAt).toDateString() !== new Date().toDateString() &&
                          ` le ${new Date(c.openedAt).toLocaleDateString()}`}{" "}
                        par {c.openedBy}
                      </p>
                      <p>
                        Fond {formatAmount(c.openingAmount)} Ar + espèces encaissées {formatAmount(c.cashCollected)} Ar − dépenses
                        en espèces {formatAmount(c.cashExpenses)} Ar
                      </p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Espèces attendues : {formatAmount(c.expectedCash)} Ar
                      </p>
                      {c.otherCollected > 0 && <p>Autres moyens (hors caisse) : {formatAmount(c.otherCollected)} Ar</p>}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {c.lastClosedAt
                        ? `Dernière clôture le ${new Date(c.lastClosedAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}`
                        : "Jamais ouverte"}
                      {c.lastDifference !== null && c.lastDifference !== 0 && (
                        <span className={c.lastDifference < 0 ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}>
                          {" "}
                          · écart {c.lastDifference > 0 ? "+" : ""}
                          {formatAmount(c.lastDifference)} Ar
                        </span>
                      )}
                      {" — aucune vente possible tant qu'elle est fermée."}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div data-tour="dashboard-receivables" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100">Créances clients</h2>
            <Link
              to="/historique-ventes?statut=DUE"
              className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Voir toutes →
            </Link>
          </div>
          {receivables.salesCount === 0 ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">Aucune créance : toutes les ventes sont payées.</p>
          ) : (
            <>
              <p className="text-2xl font-bold text-red-600 dark:text-red-400">{formatAmount(receivables.total)} Ar</p>
              <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
                restant dû sur {receivables.salesCount} vente{receivables.salesCount > 1 ? "s" : ""} ({receivables.clientsCount}{" "}
                client{receivables.clientsCount > 1 ? "s" : ""})
              </p>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">Les plus anciennes</p>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {receivables.oldest.map((r) => {
                  const days = Math.floor((now - new Date(r.createdAt).getTime()) / (24 * 60 * 60 * 1000));
                  return (
                    <li key={r.saleId}>
                      <Link
                        to={`/historique-ventes?sale=${r.saleId}`}
                        className="-mx-2 flex items-center justify-between rounded px-2 py-2 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <span className="text-slate-700 dark:text-slate-300">
                          {r.clientName}
                          <span className="text-slate-400 dark:text-slate-500">
                            {" "}
                            — {new Date(r.createdAt).toLocaleDateString()} · {days === 0 ? "aujourd'hui" : `il y a ${days} j`}
                          </span>
                        </span>
                        <span className="font-medium text-red-600 dark:text-red-400">{formatAmount(r.remaining)} Ar</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>

      <div data-tour="dashboard-low-stock" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">Alertes de stock bas</h2>
        <p className="mb-2 text-xs text-slate-400 dark:text-slate-500">Cliquez sur une ligne pour ouvrir le produit.</p>
        {lowStock.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">Aucune alerte, tous les stocks vendables sont au-dessus du seuil.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {lowStock.map((a) => (
              <li key={`${a.productId}-${a.locationId ?? "aucun"}`}>
                <Link to={productLink(a.productId, a.locationId)} className={alertRowClass}>
                  <span className="text-slate-700 dark:text-slate-300">
                    {a.productName}{" "}
                    <span className="text-slate-400 dark:text-slate-500">— {a.locationName ?? "jamais entré en stock"}</span>
                    {a.expiredQuantity > 0 && (
                      <span className="text-red-500 dark:text-red-400"> · {a.expiredQuantity} périmé(s) non compté(s)</span>
                    )}
                  </span>
                  <span className="shrink-0 font-medium text-red-600 dark:text-red-400">
                    {a.quantity} / seuil {a.alertThreshold}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div data-tour="dashboard-expiring" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">Produits qui périment bientôt</h2>
        <p className="mb-2 text-xs text-slate-400 dark:text-slate-500">
          Cliquez sur un lot pour ouvrir son stock : retirer un lot périmé ou corriger sa date.
        </p>
        {expiring.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">
            Aucun lot ne périme dans les {settings.expiryAlertDays} prochains jours.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {expiring.map((b) => (
              <li key={b.batchId}>
                <Link to={productLink(b.productId, b.locationId)} className={alertRowClass}>
                  <span className="text-slate-700 dark:text-slate-300">
                    {b.productName} <span className="text-slate-400 dark:text-slate-500">— {b.locationName}</span>
                    <span className="text-slate-400 dark:text-slate-500"> · {b.quantity} unité(s)</span>
                  </span>
                  <span className={`shrink-0 font-medium ${b.daysLeft < 0 ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}>
                    {formatExpiryDate(b.expiryDate)}
                    {" — "}
                    {b.daysLeft < 0 ? `périmé depuis ${Math.abs(b.daysLeft)} j` : `dans ${b.daysLeft} j`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div data-tour="dashboard-slow" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">Produits peu vendus</h2>
        <p className="mb-2 text-xs text-slate-400 dark:text-slate-500">Cliquez sur une ligne pour ouvrir le produit.</p>
        {slowMoving.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">
            Tous les produits actifs se sont vendus au moins une fois dans les {settings.slowMovingDays} derniers jours.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {slowMoving.map((p) => (
              <li key={p.productId}>
                <Link to={productLink(p.productId)} className={alertRowClass}>
                  <span className="text-slate-700 dark:text-slate-300">{p.productName}</span>
                  <span className="shrink-0 font-medium text-slate-500 dark:text-slate-400">
                    {p.lastSaleDate ? `Dernière vente le ${new Date(p.lastSaleDate).toLocaleDateString()}` : "Jamais vendu"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

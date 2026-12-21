import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { Location, Supplier } from "../lib/types";
import { formatAmount } from "../lib/format";
import { REPLENISHMENT_COVER_DAYS, REPLENISHMENT_SALES_DAYS } from "../lib/replenishment";
import { Button } from "../components/ui/Button";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { TableContainer } from "../components/ui/TableContainer";

type Row = {
  productId: string;
  name: string;
  sku: string | null;
  unit: { name: string; symbol: string | null };
  category: { name: string; code: string };
  alertThreshold: number;
  purchasePrice: number;
  sellable: number;
  incoming: number;
  sold: number;
  dailySales: number;
  coverage: number | null;
  suggested: number;
  lastSupplier: { id: string; name: string } | null;
  lastUnitPrice: number | null;
  lastOrderDate: string | null;
};

type Suggestions = { location: { id: string; name: string }; salesDays: number; coverDays: number; rows: Row[] };

type Edit = { selected: boolean; quantity: string; supplierId: string; unitPrice: string };

type CreatedOrder = { id: string; supplierName: string; itemCount: number; total: number };

const selectClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const cellInputClass =
  "rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

// Saisies de départ : quantité suggérée, dernier fournisseur et dernier prix payé
// (sinon le prix d'achat du produit) ; cochés si un fournisseur est connu.
function initialEdits(rows: Row[], preselect: boolean): Record<string, Edit> {
  return Object.fromEntries(
    rows.map((r) => [
      r.productId,
      {
        selected: preselect && r.lastSupplier !== null,
        quantity: String(r.suggested),
        supplierId: r.lastSupplier?.id ?? "",
        unitPrice: String(r.lastUnitPrice ?? r.purchasePrice),
      },
    ])
  );
}

function suggestionsUrl(locationId: string, salesDays: number, coverDays: number) {
  return `/replenishment?locationId=${encodeURIComponent(locationId)}&salesDays=${salesDays}&coverDays=${coverDays}&tzOffset=${new Date().getTimezoneOffset()}`;
}

// Produits à recommander pour un emplacement, et création des commandes fournisseurs.
export function ReplenishmentPage() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [locationId, setLocationId] = useState("");
  const [salesDays, setSalesDays] = useState(30);
  const [coverDays, setCoverDays] = useState(30);
  const [data, setData] = useState<Suggestions | null>(null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedOrder[] | null>(null);

  useEffect(() => {
    Promise.all([api.get<Location[]>("/locations"), api.get<Supplier[]>("/suppliers")])
      .then(([l, s]) => {
        const active = l.filter((loc) => loc.isActive);
        setLocations(active);
        setSuppliers([...s].sort((a, b) => a.name.localeCompare(b.name, "fr")));
        setLocationId(active[0]?.id ?? "");
        if (active.length === 0) setLoading(false);
      })
      .catch((e) => {
        setError(e instanceof ApiError ? e.message : "Erreur de chargement");
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!locationId) return;
    setRefreshing(true);
    setError(null);
    api
      .get<Suggestions>(suggestionsUrl(locationId, salesDays, coverDays))
      .then((d) => {
        setData(d);
        setEdits(initialEdits(d.rows, true));
        setCreated(null);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"))
      .finally(() => {
        setRefreshing(false);
        setLoading(false);
      });
  }, [locationId, salesDays, coverDays]);

  function setEdit(productId: string, patch: Partial<Edit>) {
    setEdits((prev) => ({ ...prev, [productId]: { ...prev[productId], ...patch } }));
  }

  const rows = data?.rows ?? [];
  const selectedRows = rows.filter((r) => edits[r.productId]?.selected);
  const missingSupplier = selectedRows.filter((r) => !edits[r.productId].supplierId).length;
  const invalidQuantity = selectedRows.filter((r) => !(Number(edits[r.productId].quantity) > 0)).length;
  const supplierCount = new Set(selectedRows.map((r) => edits[r.productId].supplierId).filter(Boolean)).size;
  const totalCost = selectedRows.reduce(
    (sum, r) => sum + (Number(edits[r.productId].quantity) || 0) * (Number(edits[r.productId].unitPrice) || 0),
    0
  );
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;

  async function createOrders() {
    setCreating(true);
    setError(null);
    try {
      const res = await api.post<{ orders: CreatedOrder[] }>("/replenishment/orders", {
        locationId,
        lines: selectedRows.map((r) => ({
          productId: r.productId,
          supplierId: edits[r.productId].supplierId,
          quantity: Number(edits[r.productId].quantity),
          unitPrice: Number(edits[r.productId].unitPrice),
        })),
      });
      setCreated(res.orders);
      // Les quantités commandées passent « en commande » : suggestions recalculées.
      const d = await api.get<Suggestions>(suggestionsUrl(locationId, salesDays, coverDays));
      setData(d);
      setEdits(initialEdits(d.rows, false));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de la création des commandes");
    } finally {
      setCreating(false);
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1.5">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Réapprovisionnement</h1>
        <HelpTooltip text="Produits à recommander pour un emplacement : la quantité suggérée permet de tenir la durée choisie au rythme des ventes récentes, en restant au-dessus du seuil d'alerte, compte tenu du stock vendable et de ce qui est déjà en commande." />
      </div>

      <div data-tour="replenishment-settings" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Emplacement
          <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className={selectClass}>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            Ventes des
            <HelpTooltip text="Période sur laquelle on calcule le rythme de vente (ventes non annulées de cet emplacement, retours déduits)." />
          </span>
          <select value={salesDays} onChange={(e) => setSalesDays(Number(e.target.value))} className={selectClass}>
            {REPLENISHMENT_SALES_DAYS.map((d) => (
              <option key={d} value={d}>
                {d} derniers jours
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            Couvrir
            <HelpTooltip text="Durée pendant laquelle le stock doit tenir après la commande (délai de livraison compris)." />
          </span>
          <select value={coverDays} onChange={(e) => setCoverDays(Number(e.target.value))} className={selectClass}>
            {REPLENISHMENT_COVER_DAYS.map((d) => (
              <option key={d} value={d}>
                {d} jours
              </option>
            ))}
          </select>
        </label>
        {refreshing && <span className="pb-2 text-sm text-slate-400 dark:text-slate-500">Calcul…</span>}
      </div>

      {created && created.length > 0 && (
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
          {created.length} commande{created.length > 1 ? "s" : ""} créée{created.length > 1 ? "s" : ""} (en attente de réception) :{" "}
          {created.map((o, i) => (
            <span key={o.id}>
              {i > 0 ? ", " : ""}
              <Link to={`/commandes/${o.id}`} className="font-medium underline">
                {o.supplierName}
              </Link>{" "}
              ({o.itemCount} produit{o.itemCount > 1 ? "s" : ""}, {formatAmount(o.total)} Ar)
            </span>
          ))}
          .
        </div>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}

      <TableContainer reserve={140}>
        <table data-tour="replenishment-table" className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="w-8 px-3 py-2">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => rows.forEach((r) => setEdit(r.productId, { selected: !allSelected }))}
                  aria-label="Tout sélectionner"
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                />
              </th>
              <th className="px-3 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Produit</th>
              <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Vendable</th>
              <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-400">En commande</th>
              <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Vendu</th>
              <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  Couverture
                  <HelpTooltip text="Nombre de jours que durera le stock vendable plus ce qui est en commande, au rythme des ventes de la période." />
                </span>
              </th>
              <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-400">À commander</th>
              <th className="px-3 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Fournisseur</th>
              <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Prix d'achat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.length === 0 && !refreshing && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  Rien à commander pour cet emplacement avec ces réglages.
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const e = edits[r.productId];
              if (!e) return null;
              const unit = r.unit.symbol ?? r.unit.name;
              const urgent = r.sellable === 0 || r.sellable <= r.alertThreshold;
              return (
                <tr key={r.productId} className="text-slate-700 dark:text-slate-300">
                  <td className="w-8 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={e.selected}
                      onChange={() => setEdit(r.productId, { selected: !e.selected })}
                      aria-label={`Commander ${r.name}`}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <Link to={`/produits/${r.productId}`} className="hover:underline">
                      {r.name}
                    </Link>
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      {r.category.code} · {unit} · seuil {r.alertThreshold}
                    </span>
                  </td>
                  <td className={`px-3 py-2 text-right font-medium ${urgent ? "text-red-600 dark:text-red-400" : ""}`}>{r.sellable}</td>
                  <td className="px-3 py-2 text-right">{r.incoming || "—"}</td>
                  <td className="px-3 py-2 text-right">
                    {r.sold}
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      {r.dailySales.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}/jour
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">{r.coverage === null ? "—" : `${r.coverage} j`}</td>
                  <td className="px-3 py-2 text-right">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={e.quantity}
                      onChange={(ev) => setEdit(r.productId, { quantity: ev.target.value.replace(/[^\d]/g, ""), selected: true })}
                      aria-label={`Quantité à commander de ${r.name}`}
                      className={`w-20 text-right ${cellInputClass}`}
                    />
                    {Number(e.quantity) !== r.suggested && (
                      <span className="block text-xs text-slate-400 dark:text-slate-500">suggéré {r.suggested}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={e.supplierId}
                      onChange={(ev) => setEdit(r.productId, { supplierId: ev.target.value, selected: true })}
                      aria-label={`Fournisseur de ${r.name}`}
                      className={`max-w-[12rem] ${cellInputClass} ${e.selected && !e.supplierId ? "border-red-400 dark:border-red-500" : ""}`}
                    >
                      <option value="">Choisir…</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    {r.lastSupplier && r.lastOrderDate && (
                      <span className="block text-xs text-slate-400 dark:text-slate-500">
                        dernier : {r.lastSupplier.name}, {new Date(r.lastOrderDate).toLocaleDateString("fr-FR")}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      inputMode="decimal"
                      value={e.unitPrice}
                      onChange={(ev) => setEdit(r.productId, { unitPrice: ev.target.value.replace(",", ".").replace(/[^\d.]/g, "") })}
                      aria-label={`Prix d'achat de ${r.name}`}
                      className={`w-24 text-right ${cellInputClass}`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableContainer>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800">
        <span className="text-slate-700 dark:text-slate-300">
          {selectedRows.length} produit{selectedRows.length > 1 ? "s" : ""} sélectionné{selectedRows.length > 1 ? "s" : ""}
          {supplierCount > 0 ? ` · ${supplierCount} commande${supplierCount > 1 ? "s" : ""}` : ""} · {formatAmount(totalCost)} Ar
          {missingSupplier > 0 && (
            <span className="ml-2 text-red-600 dark:text-red-400">
              {missingSupplier} sans fournisseur
            </span>
          )}
          {invalidQuantity > 0 && <span className="ml-2 text-red-600 dark:text-red-400">{invalidQuantity} quantité(s) invalide(s)</span>}
        </span>
        <Button
          data-tour="replenishment-create"
          onClick={createOrders}
          disabled={creating || selectedRows.length === 0 || missingSupplier > 0 || invalidQuantity > 0}
        >
          {creating ? "Création…" : "Créer les commandes"}
        </Button>
      </div>
    </div>
  );
}

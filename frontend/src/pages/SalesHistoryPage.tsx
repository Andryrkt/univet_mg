import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { Location, Paginated, Product, Sale, Service } from "../lib/types";
import { Modal } from "../components/ui/Modal";
import { Input } from "../components/ui/Input";
import { AmountInput } from "../components/ui/AmountInput";
import { Select } from "../components/ui/Select";
import { Button } from "../components/ui/Button";
import { Pagination } from "../components/ui/Pagination";
import { formatAmount } from "../lib/format";
import { SearchInput } from "../components/ui/SearchInput";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { useAuth } from "../context/AuthContext";
import { buildServiceOptions, buildSellOptions, saleLineName } from "../lib/sell-options";
import { TableContainer } from "../components/ui/TableContainer";
import { isWalkInClient } from "../lib/clients";
import { discountSourceClass, discountSourceLabel } from "../lib/pricing";

const PAGE_SIZE = 20;

const statusLabel: Record<Sale["paymentStatus"], string> = {
  PAID: "Payé",
  PARTIAL: "Partiel",
  UNPAID: "Impayé",
};

const statusClass: Record<Sale["paymentStatus"], string> = {
  PAID: "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-300",
  PARTIAL: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300",
  UNPAID: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300",
};

type SalesTotals = {
  salesCount: number;
  totalAmount: number;
  amountPaid: number;
  due: number;
  cancelledCount: number;
};

const filterSelectClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

const STATUS_FILTERS = [
  { value: "", label: "Tous les statuts" },
  { value: "DUE", label: "Avec reste dû (partielles et impayées)" },
  { value: "PAID", label: "Payées" },
  { value: "PARTIAL", label: "Partielles" },
  { value: "UNPAID", label: "Impayées" },
  { value: "CANCELLED", label: "Annulées" },
];

export function SalesHistoryPage() {
  const { user } = useAuth();
  const canManage = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [searchParams] = useSearchParams();
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Sale | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  // ?statut=DUE (lien « Créances clients » du tableau de bord) préremplit le filtre.
  const [statusFilter, setStatusFilter] = useState(() => {
    const fromUrl = searchParams.get("statut") ?? "";
    return STATUS_FILTERS.some((f) => f.value === fromUrl) ? fromUrl : "";
  });
  const [locationFilter, setLocationFilter] = useState("");
  const [sellerFilter, setSellerFilter] = useState("");
  const [locations, setLocations] = useState<Location[]>([]);
  const [sellers, setSellers] = useState<{ id: string; name: string }[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totals, setTotals] = useState<SalesTotals | null>(null);
  const [exporting, setExporting] = useState(false);

  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "OTHER">("CASH");
  const [paymentCashReceived, setPaymentCashReceived] = useState("");
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const [addOptionKey, setAddOptionKey] = useState("");
  const [addQuantity, setAddQuantity] = useState("1");
  const [addPaymentMode, setAddPaymentMode] = useState<"full" | "partial" | "unpaid">("full");
  const [addPartialAmount, setAddPartialAmount] = useState("");
  const [addPaymentMethod, setAddPaymentMethod] = useState<"CASH" | "OTHER">("CASH");
  const [addCashReceived, setAddCashReceived] = useState("");
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [cancelSaving, setCancelSaving] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [animalSaving, setAnimalSaving] = useState(false);
  const [animalError, setAnimalError] = useState<string | null>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState("");
  const [returnMethod, setReturnMethod] = useState<"CASH" | "OTHER">("CASH");
  const [returnSaving, setReturnSaving] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);

  // Filtres actifs, communs à la liste et à l'export CSV.
  function filterParams(): URLSearchParams {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    params.set("tzOffset", String(new Date().getTimezoneOffset()));
    if (statusFilter) params.set("status", statusFilter);
    if (locationFilter) params.set("locationId", locationFilter);
    if (sellerFilter) params.set("sellerId", sellerFilter);
    return params;
  }

  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const day = new Date(Date.now() - new Date().getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 10);
      await api.download(`/sales/export?${filterParams().toString()}`, `ventes-${day}.csv`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de l'export");
    } finally {
      setExporting(false);
    }
  }

  async function load(showSpinner = false) {
    if (showSpinner) setLoading(true);
    try {
      const params = filterParams();
      params.set("page", String(page));
      params.set("pageSize", String(PAGE_SIZE));
      const data = await api.get<Paginated<Sale> & { totals?: SalesTotals }>(`/sales?${params.toString()}`);
      setSales(data.items);
      setTotals(data.totals ?? null);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      return data.items;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
      return [];
    } finally {
      if (showSpinner) setLoading(false);
    }
  }

  async function loadProducts() {
    try {
      const [data, serviceList] = await Promise.all([api.get<Product[]>("/products"), api.get<Service[]>("/services").catch(() => [])]);
      setProducts(data.filter((p) => p.isActive));
      setServices(serviceList);
    } catch {
      // Non bloquant : le formulaire d'ajout de produits sera simplement vide.
    }
  }

  function resetSaleForms() {
    setPaymentAmount("");
    setPaymentMethod("CASH");
    setPaymentCashReceived("");
    setPaymentError(null);
    setAddOptionKey("");
    setAddQuantity("1");
    setAddPaymentMode("full");
    setAddPartialAmount("");
    setAddPaymentMethod("CASH");
    setAddCashReceived("");
    setAddError(null);
    setCancelError(null);
    setAnimalError(null);
    setReturnOpen(false);
    setReturnQuantities({});
    setReturnReason("");
    setReturnMethod("CASH");
    setReturnError(null);
  }

  const highlightAppliedRef = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, dateFrom, dateTo, statusFilter, locationFilter, sellerFilter]);

  useEffect(() => {
    load(true).then((data) => {
      if (highlightAppliedRef.current) return;
      highlightAppliedRef.current = true;
      const highlightId = searchParams.get("sale");
      if (highlightId) {
        const match = data.find((s) => s.id === highlightId);
        if (match) setSelected(match);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, dateFrom, dateTo, statusFilter, locationFilter, sellerFilter]);

  useEffect(() => {
    loadProducts();
    // Listes des filtres : erreurs sans gravité (le filtre reste simplement vide).
    api.get<Location[]>("/locations").then(setLocations).catch(() => setLocations([]));
    api.get<{ id: string; name: string }[]>("/sales/sellers").then(setSellers).catch(() => setSellers([]));
  }, []);

  const hasFilters = Boolean(search || dateFrom || dateTo || statusFilter || locationFilter || sellerFilter);

  function resetFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setStatusFilter("");
    setLocationFilter("");
    setSellerFilter("");
  }

  const paymentAmountValue = Number(paymentAmount) || 0;
  const paymentChange =
    paymentMethod === "CASH" && paymentCashReceived && paymentAmountValue > 0
      ? Math.max(0, Number(paymentCashReceived) - paymentAmountValue)
      : 0;

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    if (paymentMethod === "CASH" && paymentCashReceived && Number(paymentCashReceived) < paymentAmountValue) {
      setPaymentError("Le montant reçu ne peut pas être inférieur au montant payé");
      return;
    }
    setPaymentSaving(true);
    setPaymentError(null);
    try {
      const updated = await api.post<Sale>(`/sales/${selected.id}/payments`, {
        amount: paymentAmountValue,
        method: paymentMethod,
        cashReceived: paymentMethod === "CASH" && paymentCashReceived ? Number(paymentCashReceived) : undefined,
      });
      setSelected(updated);
      setPaymentAmount("");
      setPaymentMethod("CASH");
      setPaymentCashReceived("");
      await load();
    } catch (e) {
      setPaymentError(e instanceof ApiError ? e.message : "Erreur lors de l'enregistrement du paiement");
    } finally {
      setPaymentSaving(false);
    }
  }

  const addOptions = selected ? [...buildSellOptions(products, selected.location.id), ...buildServiceOptions(services)] : [];
  const selectedAddOption = addOptions.find((o) => o.key === addOptionKey);
  const addSubtotal = selectedAddOption ? selectedAddOption.unitPrice * (Number(addQuantity) || 0) : 0;
  const addChange =
    addPaymentMode === "full" && addPaymentMethod === "CASH" && addCashReceived
      ? Math.max(0, Number(addCashReceived) - addSubtotal)
      : 0;

  async function handleAddItem(e: FormEvent) {
    e.preventDefault();
    if (!selected || !selectedAddOption) return;
    const quantity = Number(addQuantity) || 0;
    if (quantity <= 0) return;
    const amountPaid =
      addPaymentMode === "full" ? addSubtotal : addPaymentMode === "unpaid" ? 0 : Number(addPartialAmount) || 0;
    if (addPaymentMode === "partial" && (amountPaid <= 0 || amountPaid >= addSubtotal)) {
      setAddError("Le montant payé partiel doit être compris entre 0 et le sous-total (exclus)");
      return;
    }
    if (addPaymentMode === "full" && addPaymentMethod === "CASH" && addCashReceived && Number(addCashReceived) < addSubtotal) {
      setAddError("Le montant reçu ne peut pas être inférieur au sous-total");
      return;
    }
    setAddSaving(true);
    setAddError(null);
    try {
      const updated = await api.post<Sale>(`/sales/${selected.id}/items`, {
        tzOffset: new Date().getTimezoneOffset(),
        items: [
          selectedAddOption.serviceId
            ? { serviceId: selectedAddOption.serviceId, quantity }
            : { productId: selectedAddOption.productId, sellUnitId: selectedAddOption.sellUnitId, quantity },
        ],
        amountPaid,
        method: addPaymentMode !== "unpaid" ? addPaymentMethod : undefined,
        cashReceived:
          addPaymentMode === "full" && addPaymentMethod === "CASH" && addCashReceived
            ? Number(addCashReceived)
            : undefined,
      });
      setSelected(updated);
      setAddOptionKey("");
      setAddQuantity("1");
      setAddPaymentMode("full");
      setAddPartialAmount("");
      setAddPaymentMethod("CASH");
      setAddCashReceived("");
      await Promise.all([load(), loadProducts()]);
    } catch (e) {
      setAddError(e instanceof ApiError ? e.message : "Erreur lors de l'ajout");
    } finally {
      setAddSaving(false);
    }
  }

  async function handleChangeAnimal(animalId: string) {
    if (!selected) return;
    setAnimalSaving(true);
    setAnimalError(null);
    try {
      const updated = await api.patch<Sale>(`/sales/${selected.id}`, { animalId: animalId || null });
      setSelected(updated);
      await load();
    } catch (e) {
      setAnimalError(e instanceof ApiError ? e.message : "Erreur lors du changement d'animal");
    } finally {
      setAnimalSaving(false);
    }
  }

  // Retour partiel : valeur reprise et effet sur l'argent, calculés comme le serveur.
  const returnLines = selected
    ? selected.items
        .map((item) => ({ item, quantity: Math.min(Math.max(Math.floor(Number(returnQuantities[item.id]) || 0), 0), item.quantity) }))
        .filter((l) => l.quantity > 0)
    : [];
  const returnGross = returnLines.reduce((sum, l) => sum + Number(l.item.unitPrice) * l.quantity, 0);
  // Remise répartie au prorata, comme le serveur : les produits rapportés ne
  // sont crédités que de ce que le client a réellement payé pour eux.
  const returnItemsTotal = selected ? selected.items.reduce((sum, i) => sum + Number(i.subtotal), 0) : 0;
  const returnDiscountShare =
    selected && returnItemsTotal > 0
      ? Math.min(Math.round((Number(selected.discountAmount) * returnGross) / returnItemsTotal), Number(selected.discountAmount))
      : 0;
  const returnAmount = returnGross - returnDiscountShare;
  const returnNewTotal = selected ? Number(selected.totalAmount) - returnAmount : 0;
  const returnRefund = selected ? Math.max(0, Number(selected.amountPaid) - returnNewTotal) : 0;
  const returnKeepsSomething = selected
    ? selected.items.reduce((sum, item) => sum + item.quantity, 0) > returnLines.reduce((sum, l) => sum + l.quantity, 0)
    : false;

  async function handleReturn(e: FormEvent) {
    e.preventDefault();
    if (!selected || returnLines.length === 0) return;
    if (!returnKeepsSomething) {
      setReturnError("Le client rapporte tous les produits : annulez plutôt la vente.");
      return;
    }
    const summary =
      returnRefund > 0
        ? `Reprendre ces produits et rembourser ${formatAmount(returnRefund)} Ar au client ?`
        : "Reprendre ces produits ? Le reste dû du client sera réduit d'autant.";
    if (!confirm(summary)) return;
    setReturnSaving(true);
    setReturnError(null);
    try {
      const updated = await api.post<Sale>(`/sales/${selected.id}/returns`, {
        items: returnLines.map((l) => ({ saleItemId: l.item.id, quantity: l.quantity })),
        reason: returnReason || undefined,
        refundMethod: returnMethod,
      });
      setSelected(updated);
      setReturnOpen(false);
      setReturnQuantities({});
      setReturnReason("");
      await Promise.all([load(), loadProducts()]);
    } catch (err) {
      setReturnError(err instanceof ApiError ? err.message : "Erreur lors du retour");
    } finally {
      setReturnSaving(false);
    }
  }

  async function handleCancel() {
    if (!selected) return;
    if (!confirm("Annuler cette vente ? Le stock vendu sera remis en stock.")) return;
    const reason = window.prompt("Motif de l'annulation (optionnel)") || undefined;
    setCancelSaving(true);
    setCancelError(null);
    try {
      const updated = await api.post<Sale>(`/sales/${selected.id}/cancel`, { reason });
      setSelected(updated);
      await Promise.all([load(), loadProducts()]);
    } catch (e) {
      setCancelError(e instanceof ApiError ? e.message : "Erreur lors de l'annulation");
    } finally {
      setCancelSaving(false);
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Historique des ventes</h1>
          <HelpTooltip text="Cliquez sur une vente pour voir son détail : encaisser un paiement en attente, ajouter des produits si le client est encore au comptoir, imprimer la facture/le ticket, ou annuler la vente." />
        </div>
        <Button
          type="button"
          variant="secondary"
          data-tour="sales-export"
          onClick={handleExport}
          disabled={exporting || total === 0}
          title="Télécharge toutes les ventes de la sélection (toutes les pages), ouvrable dans Excel ou LibreOffice"
        >
          {exporting ? "Export…" : "Exporter (CSV)"}
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par client, animal, emplacement, vendeur…" className="max-w-sm" />
        <div data-tour="sales-dates" className="flex flex-wrap items-end gap-3">
          <Input
            label={
              <span className="inline-flex items-center gap-1.5">
                Du
                <HelpTooltip text="Filtre les ventes à partir de cette date incluse. Laissez vide pour ne pas limiter le début de la période." />
              </span>
            }
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <Input label="Au" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <div data-tour="sales-filters" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Statut
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={filterSelectClass}>
              {STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Emplacement
            <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className={filterSelectClass}>
              <option value="">Tous les emplacements</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                  {l.isActive ? "" : " (désactivé)"}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Vendeur
            <select value={sellerFilter} onChange={(e) => setSellerFilter(e.target.value)} className={filterSelectClass}>
              <option value="">Tous les vendeurs</option>
              {sellers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="pb-2 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            Réinitialiser les filtres
          </button>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      {totals && (
        <section data-tour="sales-totals" aria-label="Totaux de la sélection" className="space-y-1">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <TotalTile label={hasFilters ? "Ventes sélectionnées" : "Ventes"} value={String(totals.salesCount)} />
            <TotalTile label="Montant total" value={`${formatAmount(totals.totalAmount)} Ar`} />
            <TotalTile label="Encaissé" value={`${formatAmount(totals.amountPaid)} Ar`} />
            <TotalTile
              label="Reste dû"
              value={`${formatAmount(totals.due)} Ar`}
              emphasis={totals.due > 0}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sur toutes les pages de la sélection
            {totals.cancelledCount > 0
              ? ` · ${totals.cancelledCount} vente${totals.cancelledCount > 1 ? "s" : ""} annulée${totals.cancelledCount > 1 ? "s" : ""} non comptée${totals.cancelledCount > 1 ? "s" : ""} dans les montants`
              : ""}
          </p>
        </section>
      )}

      <TableContainer scrollKey={page}>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Date</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Client</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Emplacement</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Vendeur</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  Paiement
                  <HelpTooltip text="« Payé » : rien ne reste dû. « Partiel » : une partie a été encaissée, le reste est enregistrable depuis le détail. « Impayé » : vente à crédit, rien encaissé pour l'instant." />
                </span>
              </th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {sales.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  {hasFilters ? "Aucun résultat" : "Aucune vente"}
                </td>
              </tr>
            ) : (
              sales.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => {
                    setSelected(s);
                    resetSaleForms();
                  }}
                  className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${s.cancelledAt ? "opacity-50" : ""}`}
                >
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{new Date(s.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                    {s.client.name}
                    {s.animal && <span className="block text-xs text-slate-500 dark:text-slate-400">pour {s.animal.name}</span>}
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{s.location.name}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{s.seller.name}</td>
                  <td className="px-4 py-2">
                    {s.cancelledAt ? (
                      <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                        Annulée
                      </span>
                    ) : (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusClass[s.paymentStatus]}`}>
                        {statusLabel[s.paymentStatus]}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right font-medium text-slate-900 dark:text-slate-100">
                    {formatAmount(s.totalAmount)} Ar
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />

      <Modal open={!!selected} onClose={() => setSelected(null)} title="Détail de la vente">
        {selected && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {new Date(selected.createdAt).toLocaleString()} · {selected.client.name} · {selected.location.name} · vendu par{" "}
                {selected.seller.name}
              </p>
              <div className="flex shrink-0 gap-3">
                <Link
                  to={`/ventes/${selected.id}/imprimer`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  Facture
                </Link>
                <Link
                  to={`/ventes/${selected.id}/ticket`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  Ticket de caisse
                </Link>
              </div>
            </div>

            {!selected.cancelledAt && (selected.client.animals?.length ?? 0) > 0 ? (
              <Select
                label="Animal concerné"
                value={selected.animalId ?? ""}
                onChange={(e) => handleChangeAnimal(e.target.value)}
                disabled={animalSaving}
              >
                <option value="">Aucun en particulier</option>
                {selected.client.animals.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {a.species}
                  </option>
                ))}
              </Select>
            ) : (
              selected.animal && (
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Animal concerné : {selected.animal.name} ({selected.animal.species})
                </p>
              )
            )}
            {animalError && (
              <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{animalError}</p>
            )}

            {selected.cancelledAt && (
              <p className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-600 dark:text-slate-400">
                Vente annulée le {new Date(selected.cancelledAt).toLocaleString()} par {selected.cancelledBy?.name}
                {selected.cancelReason ? ` — ${selected.cancelReason}` : ""}
                {Number(selected.amountPaid) > 0 ? ` (${formatAmount(selected.amountPaid)} Ar restaient encaissés — à rembourser si nécessaire)` : ""}
              </p>
            )}

            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {selected.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between py-2">
                  <span className="text-slate-700 dark:text-slate-300">
                    {saleLineName(item)} × {item.quantity} {item.unitLabel}
                    {item.returnedQuantity > 0 && (
                      <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                        ({item.returnedQuantity} retourné{item.returnedQuantity > 1 ? "s" : ""})
                      </span>
                    )}
                    {item.discountSource && (
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        <span className={`mr-1 rounded-full px-1.5 py-0.5 font-medium ${discountSourceClass[item.discountSource]}`}>
                          {discountSourceLabel[item.discountSource]}
                        </span>
                        {item.discountLabel} · {formatAmount(item.unitPrice)} Ar au lieu de {formatAmount(item.listUnitPrice)} Ar
                      </span>
                    )}
                  </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{formatAmount(item.subtotal)} Ar</span>
                </li>
              ))}
            </ul>
            {Number(selected.discountAmount) > 0 && (
              <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
                <span>
                  Remise{selected.discountReason ? ` — ${selected.discountReason}` : ""}
                </span>
                <span>− {formatAmount(selected.discountAmount)} Ar</span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-semibold text-slate-900 dark:text-slate-100">
              <span>Total</span>
              <span>{formatAmount(selected.totalAmount)} Ar</span>
            </div>

            <div className="space-y-2 rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Statut</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusClass[selected.paymentStatus]}`}>
                  {statusLabel[selected.paymentStatus]}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300">
                <span>Payé</span>
                <span>{formatAmount(selected.amountPaid)} Ar</span>
              </div>
              {selected.paymentStatus !== "PAID" && (
                <div className="flex items-center justify-between text-sm font-medium text-amber-600 dark:text-amber-400">
                  <span>Reste dû</span>
                  <span>{formatAmount(Number(selected.totalAmount) - Number(selected.amountPaid))} Ar</span>
                </div>
              )}

              {selected.payments.length > 0 && (
                <ul className="space-y-1 border-t border-slate-200 dark:border-slate-800 pt-2 text-xs text-slate-500 dark:text-slate-400">
                  {selected.payments.map((p) => {
                    const change = p.cashReceived ? Number(p.cashReceived) - Number(p.amount) : 0;
                    return (
                      <li key={p.id} className="flex items-center justify-between">
                        <span>
                          {new Date(p.createdAt).toLocaleString()} · {p.createdBy.name} ·{" "}
                          {Number(p.amount) < 0 ? "Remboursement " : ""}
                          {p.method === "CASH" ? "Espèces" : "Autre"}
                          {p.cashReceived && (
                            <>
                              {" "}
                              (reçu {formatAmount(p.cashReceived)} Ar
                              {change > 0 ? `, rendu ${formatAmount(change)} Ar` : ""})
                            </>
                          )}
                        </span>
                        <span>{formatAmount(p.amount)} Ar</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {selected.returns && selected.returns.length > 0 && (
              <div className="space-y-1 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-400">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Retours</p>
                {selected.returns.map((r) => (
                  <div key={r.id}>
                    <p>
                      {new Date(r.createdAt).toLocaleString()} · {r.createdBy.name} ·{" "}
                      {r.items.map((i) => `${i.quantity} ${i.saleItem.unitLabel} ${saleLineName(i.saleItem)}`).join(", ")} ·{" "}
                      {formatAmount(r.amount)} Ar repris
                      {Number(r.refundAmount) > 0
                        ? ` · ${formatAmount(r.refundAmount)} Ar remboursés (${r.refundMethod === "OTHER" ? "Autre" : "Espèces"})`
                        : ""}
                    </p>
                    {r.reason && <p className="italic">« {r.reason} »</p>}
                  </div>
                ))}
              </div>
            )}

            {selected.paymentStatus !== "PAID" && !selected.cancelledAt && (
              <form onSubmit={handleRecordPayment} className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                {paymentError && (
                  <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{paymentError}</p>
                )}
                <AmountInput
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      Enregistrer un paiement
                      <HelpTooltip text="Montant que le client vous remet maintenant pour réduire (ou solder) le « Reste dû » affiché ci-dessus." />
                    </span>
                  }
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                />
                {paymentAmountValue > 0 && (
                  <>
                    <div className="flex gap-4 text-sm text-slate-700 dark:text-slate-300">
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="recordPaymentMethod"
                          checked={paymentMethod === "CASH"}
                          onChange={() => setPaymentMethod("CASH")}
                        />
                        Espèces
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="recordPaymentMethod"
                          checked={paymentMethod === "OTHER"}
                          onChange={() => setPaymentMethod("OTHER")}
                        />
                        Autre (Mvola, carte…)
                      </label>
                    </div>
                    {paymentMethod === "CASH" && (
                      <AmountInput
                        label="Montant reçu (espèces)"
                        placeholder={String(paymentAmountValue)}
                        value={paymentCashReceived}
                        onChange={(e) => setPaymentCashReceived(e.target.value)}
                      />
                    )}
                    {paymentChange > 0 && (
                      <p className="text-sm text-green-600 dark:text-green-400">
                        Rendu à remettre : {formatAmount(paymentChange)} Ar
                      </p>
                    )}
                  </>
                )}
                <Button type="submit" className="w-full" disabled={paymentSaving}>
                  {paymentSaving ? "Enregistrement…" : "Enregistrer le paiement"}
                </Button>
              </form>
            )}

            {!selected.cancelledAt && (
              <form onSubmit={handleAddItem} className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                  Ajouter des produits ou des soins (client déjà en caisse)
                  <HelpTooltip text="Ajoute une ligne supplémentaire à cette vente déjà validée — utile si le client, encore au comptoir, veut d'autres produits ou un soin de plus. Le paiement de cette ligne se gère séparément (intégral, partiel ou à crédit)." />
                </p>
                {addError && (
                  <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{addError}</p>
                )}
                <Select label="Produit ou soin" value={addOptionKey} onChange={(e) => setAddOptionKey(e.target.value)}>
                  <option value="">Sélectionner…</option>
                  {addOptions.map((o) => (
                    <option key={o.key} value={o.key} disabled={o.maxQuantity <= 0}>
                      {o.serviceId
                        ? `Soin : ${o.productName} — ${formatAmount(o.unitPrice)} Ar (${o.unitLabel})`
                        : `${o.productName} — ${formatAmount(o.unitPrice)} Ar (${o.unitLabel}, stock: ${o.maxQuantity}${o.expiredQuantity > 0 ? `, ${o.expiredQuantity} périmé non vendable` : ""})`}
                    </option>
                  ))}
                </Select>
                <Input
                  label="Quantité"
                  type="number"
                  min="1"
                  max={selectedAddOption?.maxQuantity}
                  value={addQuantity}
                  onChange={(e) => setAddQuantity(e.target.value)}
                />
                {selectedAddOption && (
                  <>
                    <div className="flex flex-col gap-1.5 text-sm text-slate-700 dark:text-slate-300">
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="addPaymentMode"
                          checked={addPaymentMode === "full"}
                          onChange={() => setAddPaymentMode("full")}
                        />
                        Payé intégralement ({formatAmount(addSubtotal)} Ar)
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="addPaymentMode"
                          checked={addPaymentMode === "partial"}
                          onChange={() => setAddPaymentMode("partial")}
                          disabled={isWalkInClient(selected.clientId)}
                        />
                        Paiement partiel
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="addPaymentMode"
                          checked={addPaymentMode === "unpaid"}
                          onChange={() => setAddPaymentMode("unpaid")}
                          disabled={isWalkInClient(selected.clientId)}
                        />
                        À crédit
                      </label>
                    </div>
                    {isWalkInClient(selected.clientId) && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Vente au client de passage : l'ajout doit être payé intégralement.
                      </p>
                    )}
                    {addPaymentMode === "partial" && (
                      <AmountInput
                        label="Montant payé maintenant"
                        value={addPartialAmount}
                        onChange={(e) => setAddPartialAmount(e.target.value)}
                      />
                    )}
                    {addPaymentMode !== "unpaid" && (
                      <div className="flex gap-4 text-sm text-slate-700 dark:text-slate-300">
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="addPaymentMethod"
                            checked={addPaymentMethod === "CASH"}
                            onChange={() => setAddPaymentMethod("CASH")}
                          />
                          Espèces
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="addPaymentMethod"
                            checked={addPaymentMethod === "OTHER"}
                            onChange={() => setAddPaymentMethod("OTHER")}
                          />
                          Autre (Mvola, carte…)
                        </label>
                      </div>
                    )}
                    {addPaymentMode === "full" && (
                      <>
                        {addPaymentMethod === "CASH" && (
                          <AmountInput
                            label="Montant reçu (espèces)"
                            placeholder={String(addSubtotal)}
                            value={addCashReceived}
                            onChange={(e) => setAddCashReceived(e.target.value)}
                          />
                        )}
                        {addChange > 0 && (
                          <p className="text-sm text-green-600 dark:text-green-400">
                            Rendu à remettre : {formatAmount(addChange)} Ar
                          </p>
                        )}
                      </>
                    )}
                  </>
                )}
                <Button type="submit" className="w-full" disabled={addSaving || !selectedAddOption}>
                  {addSaving ? "Ajout…" : "Ajouter à la vente"}
                </Button>
              </form>
            )}

            {canManage && !selected.cancelledAt && (
              <div data-tour="sale-return" className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                {!returnOpen ? (
                  <Button type="button" variant="secondary" className="w-full" onClick={() => setReturnOpen(true)}>
                    Retour de produits
                  </Button>
                ) : (
                  <form onSubmit={handleReturn} className="space-y-2">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                      Retour de produits
                      <HelpTooltip text="Le client rapporte une partie des produits : indiquez les quantités reprises. Le stock est remis dans les lots d'origine et le total de la vente baisse. Si le client avait déjà payé plus que le nouveau total, la différence lui est remboursée (caisse ouverte obligatoire) ; sinon son reste dû diminue." />
                    </p>
                    {returnError && (
                      <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{returnError}</p>
                    )}
                    <ul className="space-y-1">
                      {selected.items
                        .filter((item) => item.quantity > 0)
                        .map((item) => (
                          <li key={item.id} className="flex items-center justify-between gap-3 text-sm text-slate-700 dark:text-slate-300">
                            <span>
                              {saleLineName(item)}
                              <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
                                (sur {item.quantity} {item.unitLabel} à {formatAmount(item.unitPrice)} Ar)
                              </span>
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={item.quantity}
                              step={1}
                              inputMode="numeric"
                              aria-label={`Quantité de ${saleLineName(item)} reprise`}
                              placeholder="0"
                              value={returnQuantities[item.id] ?? ""}
                              onChange={(e) => setReturnQuantities((q) => ({ ...q, [item.id]: e.target.value }))}
                              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </li>
                        ))}
                    </ul>
                    {returnGross > 0 && (
                      <div className="space-y-1 rounded-lg bg-slate-50 dark:bg-slate-950 p-2 text-sm text-slate-700 dark:text-slate-300">
                        <p className="flex justify-between">
                          <span>Valeur reprise{returnDiscountShare > 0 ? " (remise déduite)" : ""}</span>
                          <span>{formatAmount(returnAmount)} Ar</span>
                        </p>
                        <p className="flex justify-between">
                          <span>Nouveau total de la vente</span>
                          <span>{formatAmount(returnNewTotal)} Ar</span>
                        </p>
                        {returnRefund > 0 ? (
                          <>
                            <p className="flex justify-between font-semibold text-slate-900 dark:text-slate-100">
                              <span>À rembourser au client</span>
                              <span>{formatAmount(returnRefund)} Ar</span>
                            </p>
                            <div className="flex gap-4">
                              <label className="flex items-center gap-2">
                                <input type="radio" name="returnMethod" checked={returnMethod === "CASH"} onChange={() => setReturnMethod("CASH")} />
                                Espèces
                              </label>
                              <label className="flex items-center gap-2">
                                <input type="radio" name="returnMethod" checked={returnMethod === "OTHER"} onChange={() => setReturnMethod("OTHER")} />
                                Autre (Mvola, carte…)
                              </label>
                            </div>
                          </>
                        ) : (
                          <p className="flex justify-between">
                            <span>Reste dû après retour</span>
                            <span>{formatAmount(Math.max(0, returnNewTotal - Number(selected.amountPaid)))} Ar</span>
                          </p>
                        )}
                        {!returnKeepsSomething && (
                          <p className="text-amber-700 dark:text-amber-300">Tous les produits sont repris : annulez plutôt la vente.</p>
                        )}
                      </div>
                    )}
                    <Input label="Motif (optionnel)" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => {
                          setReturnOpen(false);
                          setReturnQuantities({});
                          setReturnError(null);
                        }}
                      >
                        Fermer
                      </Button>
                      <Button type="submit" className="flex-1" disabled={returnSaving || returnGross <= 0 || !returnKeepsSomething}>
                        {returnSaving ? "Enregistrement…" : "Enregistrer le retour"}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {canManage && !selected.cancelledAt && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                {cancelError && (
                  <p className="mb-2 rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{cancelError}</p>
                )}
                <Button type="button" variant="secondary" className="w-full" onClick={handleCancel} disabled={cancelSaving}>
                  {cancelSaving ? "Annulation…" : "Annuler cette vente"}
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function TotalTile({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p
        className={`text-lg font-semibold tabular-nums ${
          emphasis ? "text-amber-700 dark:text-amber-300" : "text-slate-900 dark:text-slate-100"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { Product, Category, Unit, Location } from "../lib/types";
import { buildCategoryTree, collectCategoryDescendantIds } from "../lib/categoryTree";
import { useSettings } from "../context/SettingsContext";
import {
  filterProducts,
  sortProducts,
  sellableAt,
  stockAt,
  stockByLocation,
  thresholdAt,
  type ActiveFilter,
  type SortDir,
  type SortKey,
  type StockState,
} from "../lib/product-filters";
import { generateCategoryCode } from "../lib/categoryCode";
import { formatAmount } from "../lib/format";
import type { ActivePromotion } from "../lib/pricing";
import { productPromotions } from "../lib/product-promos";
import { computeMargin, sellUnitMargin } from "../lib/margin";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { AmountInput } from "../components/ui/AmountInput";
import { Select } from "../components/ui/Select";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { ChevronDownIcon, PlusIcon, LayersIcon, PlusMinusIcon, PencilIcon, BanIcon, TrashIcon, XIcon } from "../components/ui/icons";
import { IconButton } from "../components/ui/IconButton";
import { BulkPriceModal } from "../components/products/BulkPriceModal";
import { ImportProductsModal } from "../components/products/ImportProductsModal";
import { LocationStockTable, MarginValue, PromoBadge } from "../components/products/ProductBits";
import { SearchInput } from "../components/ui/SearchInput";
import { useClientPagination } from "../hooks/useClientPagination";
import { TableContainer } from "../components/ui/TableContainer";
import { Pagination } from "../components/ui/Pagination";
import { expiredQuantity, formatExpiryDate, isExpired } from "../lib/expiry";

const filterSelectClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

type FormState = {
  name: string;
  sku: string;
  barcode: string;
  categoryId: string;
  unitId: string;
  purchasePrice: string;
  sellingPrice: string;
  alertThreshold: string;
  expiryRequired: boolean;
};

const emptyForm: FormState = {
  name: "",
  sku: "",
  barcode: "",
  categoryId: "",
  unitId: "",
  purchasePrice: "",
  sellingPrice: "",
  alertThreshold: "0",
  expiryRequired: false,
};

const emptyAdjustForm = { locationId: "", quantity: "", note: "", expiryDate: "", productBatchId: "" };

export function ProductsPage() {
  const { user } = useAuth();
  const canWrite = user?.role === "ADMIN" || user?.role === "MODERATOR";

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [stockStateFilter, setStockStateFilter] = useState<StockState>("");
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [locationThresholds, setLocationThresholds] = useState<Record<string, string>>({});
  const [promotions, setPromotions] = useState<ActivePromotion[]>([]);
  const [promoOnly, setPromoOnly] = useState(false);
  // Sélection pour la modification des prix en masse (Admin/Modérateur).
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { settings } = useSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  // Produit mis en évidence après un lien depuis le tableau de bord.
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustForm, setAdjustForm] = useState(emptyAdjustForm);
  const [batchEdit, setBatchEdit] = useState<{ id: string; expiryDate: string } | null>(null);
  const [batchSaving, setBatchSaving] = useState(false);
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [adjustIsFirstStock, setAdjustIsFirstStock] = useState(false);

  const [sellUnitsTargetId, setSellUnitsTargetId] = useState<string | null>(null);
  const [newSellUnit, setNewSellUnit] = useState({ unitId: "", conversionFactor: "", sellingPrice: "", barcode: "" });
  const [sellUnitSaving, setSellUnitSaving] = useState(false);

  async function load() {
    try {
      const [p, c, u, l] = await Promise.all([
        api.get<Product[]>("/products"),
        api.get<Category[]>("/categories"),
        api.get<Unit[]>("/units"),
        api.get<Location[]>("/locations"),
      ]);
      setProducts(p);
      setCategories(c);
      setUnits(u);
      setLocations(l.filter((loc) => loc.isActive));
      // Badges promo : un échec ne bloque pas la page.
      api
        .get<ActivePromotion[]>(`/promotions/active?tous=1&tzOffset=${new Date().getTimezoneOffset()}`)
        .then(setPromotions)
        .catch(() => setPromotions([]));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setLocationThresholds(thresholdDraftFor(null));
    setModalOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setForm({
      name: product.name,
      sku: product.sku ?? "",
      barcode: product.barcode ?? "",
      categoryId: product.categoryId,
      unitId: product.unitId,
      purchasePrice: String(product.purchasePrice ?? ""),
      sellingPrice: String(product.sellingPrice),
      alertThreshold: String(product.alertThreshold),
      expiryRequired: product.expiryRequired,
    });
    setLocationThresholds(thresholdDraftFor(product));
    setModalOpen(true);
  }

  // Seuils par emplacement de la fiche en cours (texte vide = seuil du produit).
  function thresholdDraftFor(product: Product | null): Record<string, string> {
    return Object.fromEntries(
      locations.map((l) => {
        const own = product?.stocks.find((s) => s.locationId === l.id)?.alertThreshold ?? null;
        return [l.id, own === null ? "" : String(own)];
      })
    );
  }

  // Envoie seulement les seuils modifiés.
  async function saveThresholds(productId: string, before: Record<string, string>) {
    const changed = Object.entries(locationThresholds).filter(([locId, v]) => (before[locId] ?? "") !== v);
    if (changed.length === 0) return;
    await api.put(`/products/${productId}/thresholds`, {
      thresholds: changed.map(([locationId, v]) => ({ locationId, alertThreshold: v === "" ? null : Number(v) })),
    });
  }

  // Pour le lien ?modifier=1 : toujours la version à jour de openEdit, sans relancer l'effet.
  const openEditRef = useRef(openEdit);
  openEditRef.current = openEdit;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      name: form.name,
      sku: form.sku || null,
      barcode: form.barcode.replace(/\s+/g, "") || null,
      categoryId: form.categoryId,
      unitId: form.unitId,
      purchasePrice: Number(form.purchasePrice),
      sellingPrice: Number(form.sellingPrice),
      alertThreshold: Number(form.alertThreshold),
      expiryRequired: form.expiryRequired,
    };
    try {
      if (editing) {
        await api.patch(`/products/${editing.id}`, { ...payload, isActive: editing.isActive });
        await saveThresholds(editing.id, thresholdDraftFor(editing));
        setModalOpen(false);
        await load();
      } else {
        const created = await api.post<Product>("/products", payload);
        await saveThresholds(created.id, thresholdDraftFor(null));
        setModalOpen(false);
        await load();
        setAdjustTarget(created);
        setAdjustForm({ ...emptyAdjustForm, locationId: locations[0]?.id ?? "" });
        setAdjustIsFirstStock(true);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCategory(rawName: string) {
    const name = rawName.trim();
    if (!name) return;
    const existing = categories.find((c) => c.parentId === null && c.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setForm((f) => ({ ...f, categoryId: existing.id }));
      return;
    }
    const code = generateCategoryCode(
      name,
      categories.map((c) => c.code)
    );
    try {
      const created = await api.post<Category>("/categories", { name, code });
      setCategories((prev) => [...prev, created]);
      setForm((f) => ({ ...f, categoryId: created.id }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de création de la catégorie");
      throw e;
    }
  }

  async function handleCreateUnit(rawName: string) {
    const name = rawName.trim();
    if (!name) return;
    const existing = units.find((u) => u.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setForm((f) => ({ ...f, unitId: existing.id }));
      return;
    }
    try {
      const created = await api.post<Unit>("/units", { name });
      setUnits((prev) => [...prev, created]);
      setForm((f) => ({ ...f, unitId: created.id }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de création de l'unité");
      throw e;
    }
  }

  async function handleDeactivate(product: Product) {
    if (!confirm(`Désactiver "${product.name}" ?`)) return;
    setError(null);
    try {
      await api.delete(`/products/${product.id}`);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur");
    }
  }

  // Lien depuis le tableau de bord : ?produit=<id> filtre la liste sur ce
  // produit et le met en évidence ; &ajuster=1&emplacement=<id> ouvre en plus
  // « Ajuster le stock » à cet emplacement (Admin/Modérateur), &modifier=1 la
  // fiche de modification (bouton de la fiche produit). Les paramètres
  // sont retirés de l'adresse une fois traités.
  useEffect(() => {
    if (loading) return;
    const productId = searchParams.get("produit");
    if (!productId) return;
    const product = products.find((p) => p.id === productId);
    if (product) {
      // Lien depuis le tableau de bord : filtres effacés pour que le produit soit visible.
      setCategoryFilter("");
      setLocationFilter("");
      setStockStateFilter("");
      setActiveFilter("all");
      setPromoOnly(false);
      setSearch(product.name);
      setHighlightId(product.id);
      if (searchParams.get("ajuster") === "1" && canWrite) {
        const locationId = searchParams.get("emplacement");
        setAdjustTarget(product);
        setAdjustForm({
          ...emptyAdjustForm,
          locationId: locationId && locations.some((l) => l.id === locationId) ? locationId : (locations[0]?.id ?? ""),
        });
        setAdjustIsFirstStock(false);
        setBatchEdit(null);
      } else if (searchParams.get("modifier") === "1" && canWrite) {
        // Bouton « Modifier » de la fiche produit.
        openEditRef.current(product);
      }
    }
    setSearchParams({}, { replace: true });
  }, [loading, products, locations, searchParams, setSearchParams, canWrite]);

  function openAdjust(product: Product, locationId?: string) {
    setAdjustTarget(product);
    setAdjustForm({ ...emptyAdjustForm, locationId: locationId ?? locations[0]?.id ?? "" });
    setAdjustIsFirstStock(false);
    setBatchEdit(null);
    setError(null);
  }

  // Prépare le retrait complet d'un lot précis : l'utilisateur vérifie puis clique sur « Appliquer ».
  function prepareBatchWithdrawal(batch: Product["batches"][number]) {
    setBatchEdit(null);
    setAdjustForm({
      locationId: batch.locationId,
      quantity: String(-batch.quantityRemaining),
      note: isExpired(batch.expiryDate) ? "Produit périmé" : "",
      expiryDate: "",
      productBatchId: batch.id,
    });
  }

  async function handleBatchDateSave() {
    if (!adjustTarget || !batchEdit) return;
    setBatchSaving(true);
    setError(null);
    try {
      const updated = await api.patch<Product>(`/products/${adjustTarget.id}/batches/${batchEdit.id}`, {
        expiryDate: batchEdit.expiryDate || null,
      });
      setAdjustTarget(updated);
      setAdjustForm((prev) => ({ ...prev, productBatchId: "" }));
      setBatchEdit(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de la correction de la date");
    } finally {
      setBatchSaving(false);
    }
  }

  async function handleAdjustSubmit(e: FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjustSaving(true);
    setError(null);
    try {
      await api.post(`/products/${adjustTarget.id}/adjustments`, {
        locationId: adjustForm.locationId,
        quantity: Number(adjustForm.quantity),
        note: adjustForm.note || null,
        expiryDate: Number(adjustForm.quantity) > 0 ? adjustForm.expiryDate || undefined : undefined,
        productBatchId: Number(adjustForm.quantity) < 0 ? adjustForm.productBatchId || undefined : undefined,
      });
      setAdjustTarget(null);
      setAdjustIsFirstStock(false);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'ajustement");
    } finally {
      setAdjustSaving(false);
    }
  }

  function openSellUnits(product: Product) {
    setSellUnitsTargetId(product.id);
    setNewSellUnit({ unitId: "", conversionFactor: "", sellingPrice: "", barcode: "" });
    setError(null);
  }

  async function handleAddSellUnit(e: FormEvent) {
    e.preventDefault();
    if (!sellUnitsTargetId) return;
    setSellUnitSaving(true);
    setError(null);
    try {
      await api.post(`/products/${sellUnitsTargetId}/sell-units`, {
        unitId: newSellUnit.unitId,
        conversionFactor: Number(newSellUnit.conversionFactor),
        sellingPrice: Number(newSellUnit.sellingPrice),
        barcode: newSellUnit.barcode.replace(/\s+/g, "") || null,
      });
      setNewSellUnit({ unitId: "", conversionFactor: "", sellingPrice: "", barcode: "" });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setSellUnitSaving(false);
    }
  }

  // Code-barres d'une unité de vente existante (vide = retiré).
  async function handleSellUnitBarcode(sellUnitId: string, current: string | null) {
    if (!sellUnitsTargetId) return;
    const value = prompt("Code-barres de cette unité (scannez ou tapez ; vide pour le retirer) :", current ?? "");
    if (value === null) return;
    setError(null);
    try {
      await api.patch(`/products/${sellUnitsTargetId}/sell-units/${sellUnitId}`, { barcode: value.replace(/\s+/g, "") || null });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    }
  }

  async function handleDeleteSellUnit(sellUnitId: string) {
    if (!sellUnitsTargetId || !confirm("Supprimer cette unité de vente ?")) return;
    setError(null);
    try {
      await api.delete(`/products/${sellUnitsTargetId}/sell-units/${sellUnitId}`);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de suppression");
    }
  }

  const sellUnitsTarget = products.find((p) => p.id === sellUnitsTargetId) ?? null;
  const batchesAtLocation = adjustTarget?.batches.filter((b) => b.locationId === adjustForm.locationId) ?? [];

  // Catégorie choisie : elle et toutes ses sous-catégories.
  const categoryIds = categoryFilter
    ? new Set([categoryFilter, ...collectCategoryDescendantIds(categories, categoryFilter)])
    : null;
  const promoProductIds = new Set(
    promotions.filter((pr) => !locationFilter || pr.locationId === null || pr.locationId === locationFilter).map((pr) => pr.productId)
  );
  const filteredProducts = sortProducts(
    filterProducts(
      promoOnly ? products.filter((p) => promoProductIds.has(p.id)) : products,
      { search, categoryIds, locationId: locationFilter, stockState: stockStateFilter, active: activeFilter },
      settings?.expiryAlertDays ?? 90
    ),
    sortKey,
    sortDir,
    locationFilter
  );
  const hasFilters = Boolean(
    search || categoryFilter || locationFilter || stockStateFilter || activeFilter !== "all" || promoOnly
  );
  const locationName = locations.find((l) => l.id === locationFilter)?.name;

  function resetFilters() {
    setSearch("");
    setCategoryFilter("");
    setLocationFilter("");
    setStockStateFilter("");
    setActiveFilter("all");
    setPromoOnly(false);
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      // Prix et stock : du plus grand au plus petit d'abord.
      setSortDir(key === "name" || key === "category" ? "asc" : "desc");
    }
  }

  function sortHeader(key: SortKey, label: string, align: "left" | "right" = "left", help?: string) {
    const active = sortKey === key;
    return (
      <th
        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
        className={`px-4 py-2 font-medium text-slate-600 dark:text-slate-400 ${align === "right" ? "text-right" : "text-left"}`}
      >
        <button
          type="button"
          onClick={() => toggleSort(key)}
          className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 ${active ? "text-slate-900 dark:text-slate-100" : ""}`}
        >
          {label}
          <span aria-hidden="true" className={`text-xs ${active ? "" : "opacity-30"}`}>
            {active ? (sortDir === "asc" ? "▲" : "▼") : "▲"}
          </span>
        </button>
        {help && (
          <span className="ml-1.5 inline-flex align-middle">
            <HelpTooltip text={help} />
          </span>
        )}
      </th>
    );
  }

  const selectedProducts = products.filter((p) => selectedIds.has(p.id));
  const allFilteredSelected = filteredProducts.length > 0 && filteredProducts.every((p) => selectedIds.has(p.id));

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Case de l'en-tête : sélectionne ou retire tous les produits filtrés (toutes les pages).
  function toggleAllFiltered() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const p of filteredProducts) {
        if (allFilteredSelected) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });
  }

  // Export du catalogue complet (CSV pour tableur, séparateur point-virgule).
  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const today = new Date().toLocaleDateString("sv-SE");
      await api.download(`/products/export?tzOffset=${new Date().getTimezoneOffset()}`, `produits-${today}.csv`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de l'export");
    } finally {
      setExporting(false);
    }
  }

  async function handleBulkDone(result: { updated: number; sellUnitsUpdated: number; skipped: { name: string; reason: string }[] }) {
    setBulkOpen(false);
    setSelectedIds(new Set());
    const parts = [`${result.updated} produit${result.updated > 1 ? "s" : ""} modifié${result.updated > 1 ? "s" : ""}`];
    if (result.sellUnitsUpdated > 0) {
      parts.push(`${result.sellUnitsUpdated} unité${result.sellUnitsUpdated > 1 ? "s" : ""} de vente`);
    }
    const ignored = result.skipped.filter((s) => s.reason !== "Prix inchangé").length;
    if (ignored > 0) parts.push(`${ignored} ignoré${ignored > 1 ? "s" : ""}`);
    setNotice(`Prix mis à jour : ${parts.join(", ")}.`);
    await load();
  }

  const { page, setPage, total, totalPages, pageItems: pagedProducts } = useClientPagination(
    filteredProducts,
    `${search}|${categoryFilter}|${locationFilter}|${stockStateFilter}|${activeFilter}|${promoOnly}|${sortKey}|${sortDir}`
  );

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Produits</h1>
          <HelpTooltip
            text={
              canWrite
                ? "Cliquez sur « Ajouter » pour créer un produit. Le tableau liste sa catégorie, son unité, ses prix d'achat/vente et son stock vendable sur tous les emplacements (en rouge si sous le seuil d'alerte). Cliquez sur le stock pour voir le détail par emplacement."
                : "Le tableau liste la catégorie, l'unité, le prix de vente et le stock vendable de chaque produit sur tous les emplacements (en rouge si sous le seuil d'alerte). Cliquez sur le stock pour voir le détail par emplacement."
            }
          />
        </div>
        <div data-tour="import-export" className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} disabled={exporting}>
            {exporting ? "Export…" : "Exporter"}
          </Button>
          {canWrite && (
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              Importer
            </Button>
          )}
          {canWrite && (
            <Button data-tour="add" onClick={openCreate}>
              <PlusIcon className="mr-1.5 h-4 w-4" />
              Ajouter
            </Button>
          )}
        </div>
      </div>

      <div data-tour="product-filters" className="flex flex-wrap items-end gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par nom, référence, catégorie…" className="max-w-sm" />
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Catégorie
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={filterSelectClass}>
            <option value="">Toutes</option>
            {buildCategoryTree(categories).map((c) => (
              <option key={c.id} value={c.id}>
                {"— ".repeat(c.depth)}
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            Emplacement
            <HelpTooltip text="Affiche le stock de cet emplacement seulement ; le filtre « Stock » s'y applique aussi." />
          </span>
          <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className={filterSelectClass}>
            <option value="">Tous</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            Stock
            <HelpTooltip
              text={`Calculé sur le stock vendable (lots périmés déduits). Rupture : plus rien à vendre. Stock bas : sous le seuil d'alerte. Péremption proche : lots qui périment dans les ${settings?.expiryAlertDays ?? 90} jours (réglable dans Paramètres).`}
            />
          </span>
          <select value={stockStateFilter} onChange={(e) => setStockStateFilter(e.target.value as StockState)} className={filterSelectClass}>
            <option value="">Tous</option>
            <option value="out">En rupture</option>
            <option value="low">Stock bas</option>
            <option value="expired">Lots périmés</option>
            <option value="expiring">Péremption proche</option>
            <option value="ok">Stock normal</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          État
          <select value={activeFilter} onChange={(e) => setActiveFilter(e.target.value as ActiveFilter)} className={filterSelectClass}>
            <option value="all">Tous</option>
            <option value="active">Actifs</option>
            <option value="inactive">Désactivés</option>
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={promoOnly}
            onChange={(e) => setPromoOnly(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
          />
          En promotion
        </label>
        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="pb-2 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            Réinitialiser les filtres
          </button>
        )}
      </div>

      {canWrite && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800">
          <span className="text-slate-700 dark:text-slate-300">
            {selectedIds.size} produit{selectedIds.size > 1 ? "s" : ""} sélectionné{selectedIds.size > 1 ? "s" : ""}
          </span>
          <Button data-tour="bulk-price" onClick={() => setBulkOpen(true)}>
            Modifier les prix
          </Button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            Tout désélectionner
          </button>
        </div>
      )}

      {notice && (
        <p className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
          {notice}
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer" className="ml-3">
            ✕
          </button>
        </p>
      )}

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <TableContainer scrollKey={page}>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              {canWrite && (
                <th className="w-8 px-3 py-2">
                  <input
                    type="checkbox"
                    data-tour="select-products"
                    checked={allFilteredSelected}
                    onChange={toggleAllFiltered}
                    aria-label="Sélectionner tous les produits filtrés"
                    title="Sélectionner tous les produits filtrés (toutes les pages)"
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                  />
                </th>
              )}
              {sortHeader("name", "Nom")}
              {sortHeader("category", "Catégorie")}
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Unité</th>
              {canWrite && sortHeader("purchasePrice", "Prix achat", "right")}
              {sortHeader("sellingPrice", "Prix vente", "right")}
              {canWrite &&
                sortHeader(
                  "margin",
                  "Marge",
                  "right",
                  "Prix de vente − prix d'achat, pour l'unité de stock. Le pourcentage est la part du prix de vente qui reste après le coût d'achat. « Prix d'achat ? » : prix d'achat non renseigné (0)."
                )}
              {sortHeader(
                "stock",
                locationName ? `Stock vendable — ${locationName}` : "Stock vendable",
                "right",
                "Quantité qu'on peut encore vendre : lots périmés déduits. Cliquez sur le chiffre d'un produit pour voir le détail par emplacement."
              )}
              {canWrite && (
                <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center justify-end gap-1.5">
                    Actions
                    <HelpTooltip text="Survolez une icône pour voir son nom. « Unités de vente » : ajoute d'autres unités pour vendre ce produit (ex. à la boîte en plus de la pièce). « Ajuster le stock » : corrige la quantité en stock. « Modifier » : change les informations du produit. « Désactiver » : le retire des ventes sans supprimer son historique." />
                  </span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredProducts.length === 0 && (
              <tr>
                <td colSpan={canWrite ? 9 : 5} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  {hasFilters
                    ? "Aucun résultat"
                    : canWrite
                      ? "Aucun produit. Cliquez sur « Ajouter » pour créer le premier."
                      : "Aucun produit"}
                </td>
              </tr>
            )}
            {pagedProducts.map((p) => {
              const loc = locationFilter || undefined;
              const sellable = sellableAt(p, loc);
              const total = stockAt(p, loc);
              const expanded = expandedId === p.id;
              return (
              <Fragment key={p.id}>
              <tr
                className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${!p.isActive ? "opacity-40" : ""} ${
                  p.id === highlightId ? "bg-blue-50 dark:bg-blue-500/10" : ""
                }`}
              >
                {canWrite && (
                  <td className="w-8 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(p.id)}
                      onChange={() => toggleSelected(p.id)}
                      aria-label={`Sélectionner ${p.name}`}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                    />
                  </td>
                )}
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                  <Link
                    to={`/produits/${p.id}`}
                    data-tour="product-link"
                    className="hover:text-slate-900 hover:underline dark:hover:text-slate-100"
                  >
                    {p.name}
                  </Link>
                  {p.sku ? <span className="ml-1 text-xs text-slate-400 dark:text-slate-500">({p.sku})</span> : null}
                  {expiredQuantity(p) > 0 && (
                    <span
                      className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300"
                      title="Lots périmés : non vendables, à retirer du stock via « Ajuster le stock »"
                    >
                      {expiredQuantity(p)} périmé{expiredQuantity(p) > 1 ? "s" : ""}
                    </span>
                  )}
                  <PromoBadge lines={productPromotions(p, promotions, locationFilter)} linkToPromotions={canWrite} />
                </td>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                  <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-600 dark:text-slate-400">
                    {p.category.code}
                  </span>{" "}
                  {p.category.name}
                </td>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{p.unit.name}</td>
                {canWrite && (
                  <td className="px-4 py-2 text-right text-slate-700 dark:text-slate-300">{formatAmount(p.purchasePrice ?? "0")}</td>
                )}
                <td className="px-4 py-2 text-right text-slate-700 dark:text-slate-300">{formatAmount(p.sellingPrice)}</td>
                {canWrite && (
                  <td data-tour="margin" className="px-4 py-2 text-right">
                    <MarginValue margin={computeMargin(p.sellingPrice, p.purchasePrice)} />
                  </td>
                )}
                <td className="px-4 py-2 text-right">
                  <button
                    type="button"
                    data-tour="stock-detail"
                    onClick={() => setExpandedId(expanded ? null : p.id)}
                    aria-expanded={expanded}
                    title="Voir le stock par emplacement"
                    className={`inline-flex items-center gap-1 rounded px-1 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      sellable <= thresholdAt(p, loc) ? "text-red-600 dark:text-red-400" : "text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {sellable}
                    <ChevronDownIcon className={`h-3.5 w-3.5 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
                  </button>
                  {total !== sellable && (
                    <div className="text-xs text-slate-400 dark:text-slate-500">sur {total} en stock</div>
                  )}
                </td>
                {canWrite && (
                  <td className="px-4 py-2">
                    <div data-tour="row-actions" className="flex items-center justify-end gap-0.5">
                      <IconButton label="Unités de vente" onClick={() => openSellUnits(p)}>
                        <LayersIcon />
                      </IconButton>
                      <IconButton label="Ajuster le stock" onClick={() => openAdjust(p)}>
                        <PlusMinusIcon />
                      </IconButton>
                      <IconButton label="Modifier" onClick={() => openEdit(p)}>
                        <PencilIcon />
                      </IconButton>
                      {p.isActive && (
                        <IconButton label="Désactiver" variant="danger" onClick={() => handleDeactivate(p)}>
                          <BanIcon />
                        </IconButton>
                      )}
                    </div>
                  </td>
                )}
              </tr>
              {expanded && (
                <tr className="bg-slate-50/60 dark:bg-slate-950/40">
                  <td colSpan={canWrite ? 9 : 5} className="px-4 py-3">
                    <LocationStockTable
                      rows={stockByLocation(p, locations)}
                      highlightLocationId={locationFilter}
                      onAdjust={canWrite ? (locationId) => openAdjust(p, locationId) : undefined}
                    />
                  </td>
                </tr>
              )}
              </Fragment>
              );
            })}
          </tbody>
        </table>
      </TableContainer>
      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Modifier le produit" : "Nouveau produit"}>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input label="Nom" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input
            label={
              <span className="inline-flex items-center gap-1.5">
                Référence (SKU)
                <HelpTooltip text="Code interne optionnel pour retrouver facilement ce produit (ex. code-barres, référence fournisseur). Laissez vide si vous n'en avez pas." />
              </span>
            }
            value={form.sku}
            onChange={(e) => setForm({ ...form, sku: e.target.value })}
          />
          <Input
            label={
              <span className="inline-flex items-center gap-1.5">
                Code-barres
                <HelpTooltip text="Code imprimé sur l'emballage de l'unité de stock (EAN…). Cliquez dans le champ puis scannez avec la douchette, ou tapez-le. Au point de vente, scanner ce code ajoute le produit au panier. Une boîte peut avoir son propre code : réglez-le dans « Unités de vente »." />
              </span>
            }
            value={form.barcode}
            inputMode="numeric"
            placeholder="Scannez ou tapez le code"
            onKeyDown={(e) => {
              // La douchette termine par Entrée : ne pas envoyer le formulaire.
              if (e.key === "Enter") e.preventDefault();
            }}
            onChange={(e) => setForm({ ...form, barcode: e.target.value })}
          />
          <Select
            label={
              <span className="inline-flex items-center gap-1.5">
                Catégorie
                <HelpTooltip text="Tapez le nom d'une catégorie existante pour la sélectionner. Si elle n'existe pas encore, tapez son nom puis cliquez sur « + Créer » : elle sera créée automatiquement (un code à 3 lettres est généré pour vous)." />
              </span>
            }
            required
            value={form.categoryId}
            onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            onCreate={handleCreateCategory}
            createLabel={(q) => `+ Créer la catégorie « ${q} »`}
          >
            <option value="">Sélectionner…</option>
            {buildCategoryTree(categories).map((c) => (
              <option key={c.id} value={c.id}>
                {"— ".repeat(c.depth)}
                {c.code} — {c.name}
              </option>
            ))}
          </Select>
          <Select
            label={
              <span className="inline-flex items-center gap-1.5">
                Unité
                <HelpTooltip text="Choisissez la plus petite unité dans laquelle le produit peut être vendu (ex. comprimé, pièce, ml — pas « boîte » si elle contient plusieurs pièces). Vous pourrez ajouter des unités de vente plus grandes (ex. la boîte) après l'enregistrement, via « Unités de vente ». Comme pour la catégorie, tapez un nom inexistant puis « + Créer » pour ajouter une nouvelle unité à la volée." />
              </span>
            }
            required
            value={form.unitId}
            onChange={(e) => setForm({ ...form, unitId: e.target.value })}
            onCreate={handleCreateUnit}
            createLabel={(q) => `+ Créer l'unité « ${q} »`}
          >
            <option value="">Sélectionner…</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <AmountInput
              label="Prix d'achat"
              required
              value={form.purchasePrice}
              onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
            />
            <AmountInput
              label={
                <span className="inline-flex items-center gap-1.5">
                  Prix de vente
                  <HelpTooltip text="Prix de vente pour l'unité de stock choisie ci-dessus. D'autres unités de vente avec leur propre prix (ex. vente à la boîte) pourront être ajoutées après l'enregistrement, via « Unités de vente »." />
                </span>
              }
              required
              value={form.sellingPrice}
              onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
            />
          </div>
          {form.purchasePrice !== "" && form.sellingPrice !== "" && (
            <p className="-mt-2 text-sm text-slate-500 dark:text-slate-400">
              Marge : <MarginValue margin={computeMargin(form.sellingPrice, form.purchasePrice)} />
            </p>
          )}
          <Input
            label={
              <span className="inline-flex items-center gap-1.5">
                Seuil d'alerte stock
                <HelpTooltip text="Quand le stock vendable (lots périmés déduits) tombe à ce niveau ou en dessous, le produit s'affiche en rouge dans la liste et une alerte apparaît sur le tableau de bord." />
              </span>
            }
            type="number"
            min="0"
            value={form.alertThreshold}
            onChange={(e) => setForm({ ...form, alertThreshold: e.target.value })}
          />
          {locations.length > 1 && (
            <details className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800" open={Object.values(locationThresholds).some((v) => v !== "")}>
              <summary className="cursor-pointer text-sm font-medium text-slate-700 dark:text-slate-300">
                Seuils par emplacement
                <span className="ml-1.5 inline-flex align-middle">
                  <HelpTooltip text="Un seuil différent pour un emplacement (ex. plus élevé pour le site principal). Laissez vide pour utiliser le seuil du produit ci-dessus. Il sert aux alertes du tableau de bord, au filtre « Stock bas » quand un emplacement est choisi et au réapprovisionnement." />
                </span>
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {locations.map((l) => (
                  <Input
                    key={l.id}
                    label={l.name}
                    type="number"
                    min="0"
                    value={locationThresholds[l.id] ?? ""}
                    placeholder={`produit (${form.alertThreshold || 0})`}
                    onChange={(e) => setLocationThresholds((t) => ({ ...t, [l.id]: e.target.value.replace(/[^\d]/g, "") }))}
                  />
                ))}
              </div>
            </details>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
              checked={form.expiryRequired}
              onChange={(e) => setForm({ ...form, expiryRequired: e.target.checked })}
            />
            Date de péremption obligatoire
            <HelpTooltip text="À cocher pour les médicaments, vaccins et autres produits périssables : chaque entrée en stock (réception de commande, ajustement positif) devra alors indiquer une date de péremption." />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!adjustTarget}
        onClose={() => {
          setAdjustTarget(null);
          setAdjustIsFirstStock(false);
          setBatchEdit(null);
        }}
        title={
          adjustTarget
            ? adjustIsFirstStock
              ? `Stock initial — ${adjustTarget.name}`
              : `Ajuster le stock — ${adjustTarget.name}`
            : "Ajuster le stock"
        }
      >
        {adjustTarget && (
          <form onSubmit={handleAdjustSubmit} className="space-y-3">
            {adjustIsFirstStock && (
              <p className="rounded-lg bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
                Produit créé. Prochaine étape : indiquez son stock initial pour qu'il soit disponible à la vente —
                ou fermez cette fenêtre si vous allez plutôt le réceptionner via une commande fournisseur.
              </p>
            )}
            {adjustTarget.stocks.length > 0 && (
              <ul className="rounded-lg border border-slate-200 dark:border-slate-800 text-sm">
                {adjustTarget.stocks.map((s) => (
                  <li key={s.id} className="flex justify-between border-b border-slate-100 dark:border-slate-800 px-3 py-1 last:border-0">
                    <span className="text-slate-600 dark:text-slate-400">{s.location.name}</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{s.quantity}</span>
                  </li>
                ))}
              </ul>
            )}
            <Select
              label={
                <span className="inline-flex items-center gap-1.5">
                  Emplacement
                  <HelpTooltip text="Le stock est suivi séparément pour chaque emplacement/point de vente. Choisissez celui concerné par cet ajustement." />
                </span>
              }
              required
              value={adjustForm.locationId}
              onChange={(e) => setAdjustForm({ ...adjustForm, locationId: e.target.value, productBatchId: "" })}
            >
              <option value="">Sélectionner…</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Stock actuel à cet emplacement :{" "}
              {adjustTarget.stocks.find((s) => s.locationId === adjustForm.locationId)?.quantity ?? 0}
            </p>
            {adjustForm.locationId && batchesAtLocation.length > 0 && (
              <ul className="rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                {batchesAtLocation.map((b) => {
                  const expired = isExpired(b.expiryDate);
                  return (
                    <li
                      key={b.id}
                      className={`flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-3 py-1 last:border-0 ${
                        expired ? "bg-red-50/60 dark:bg-red-500/5" : ""
                      }`}
                    >
                      {batchEdit?.id === b.id ? (
                        <span className="flex flex-1 items-center gap-1.5">
                          <input
                            type="date"
                            className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            value={batchEdit.expiryDate}
                            onChange={(e) => setBatchEdit({ ...batchEdit, expiryDate: e.target.value })}
                          />
                          <Button className="px-2 py-0.5 text-xs" onClick={handleBatchDateSave} disabled={batchSaving}>
                            {batchSaving ? "…" : "Enregistrer"}
                          </Button>
                          <IconButton label="Annuler" onClick={() => setBatchEdit(null)}>
                            <XIcon />
                          </IconButton>
                        </span>
                      ) : (
                        <span className={expired ? "font-medium text-red-700 dark:text-red-300" : "text-slate-500 dark:text-slate-400"}>
                          {b.expiryDate
                            ? `${expired ? "Périmé depuis le" : "Périme le"} ${formatExpiryDate(b.expiryDate)}`
                            : "Sans date de péremption"}
                          {expired && " — non vendable"}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <span className="font-medium text-slate-700 dark:text-slate-300">{b.quantityRemaining}</span>
                        {batchEdit?.id !== b.id && (
                          <>
                            <IconButton
                              label="Corriger la date"
                              onClick={() => setBatchEdit({ id: b.id, expiryDate: b.expiryDate ? b.expiryDate.slice(0, 10) : "" })}
                            >
                              <PencilIcon className="h-3.5 w-3.5" />
                            </IconButton>
                            <IconButton label="Retirer ce lot" variant="danger" onClick={() => prepareBatchWithdrawal(b)}>
                              <TrashIcon className="h-3.5 w-3.5" />
                            </IconButton>
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <Input
              label={
                <span className="inline-flex items-center gap-1.5">
                  Quantité (positive pour ajouter, négative pour retirer)
                  <HelpTooltip text="C'est une variation à appliquer au stock actuel de cet emplacement, pas la nouvelle quantité totale. Ex. : -2 retire 2 unités, peu importe le stock actuel." />
                </span>
              }
              type="number"
              step="1"
              required
              value={adjustForm.quantity}
              onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
            />
            {Number(adjustForm.quantity) < 0 && batchesAtLocation.length > 0 && (
              <Select
                label={
                  <span className="inline-flex items-center gap-1.5">
                    Lot à retirer
                    <HelpTooltip text="Par défaut, la quantité est retirée du lot qui périme le plus tôt. Choisissez un lot précis pour retirer par exemple un lot périmé ou abîmé." />
                  </span>
                }
                value={adjustForm.productBatchId}
                onChange={(e) => setAdjustForm({ ...adjustForm, productBatchId: e.target.value })}
              >
                <option value="">Automatique (le plus proche de la péremption)</option>
                {batchesAtLocation.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.expiryDate
                      ? `${isExpired(b.expiryDate) ? "Périmé" : "Périme"} le ${formatExpiryDate(b.expiryDate)}`
                      : "Sans date de péremption"}{" "}
                    — {b.quantityRemaining} en stock
                  </option>
                ))}
              </Select>
            )}
            {Number(adjustForm.quantity) > 0 && (
              <Input
                label={
                  <span className="inline-flex items-center gap-1.5">
                    {adjustTarget.expiryRequired ? "Date de péremption" : "Date de péremption (optionnel)"}
                    <HelpTooltip
                      text={
                        adjustTarget.expiryRequired
                          ? "Obligatoire pour ce produit. La quantité forme un lot suivi séparément, visible dans « Mouvements de stock » et dans les alertes de péremption du tableau de bord."
                          : "Si vous en indiquez une, cette quantité forme un nouveau lot suivi séparément, visible dans « Mouvements de stock » et dans les alertes de péremption du tableau de bord."
                      }
                    />
                  </span>
                }
                type="date"
                required={adjustTarget.expiryRequired}
                value={adjustForm.expiryDate}
                onChange={(e) => setAdjustForm({ ...adjustForm, expiryDate: e.target.value })}
              />
            )}
            <Input
              label={
                <span className="inline-flex items-center gap-1.5">
                  Motif (optionnel)
                  <HelpTooltip text="Note libre conservée dans l'historique des mouvements de stock, utile pour se souvenir de la raison de cet ajustement (ex. inventaire, casse, produit périmé)." />
                </span>
              }
              placeholder="Ex : stock initial, inventaire, produit périmé…"
              value={adjustForm.note}
              onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAdjustTarget(null)}>
                Annuler
              </Button>
              <Button type="submit" disabled={adjustSaving}>
                {adjustSaving ? "Enregistrement…" : "Appliquer"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {canWrite && (
        <ImportProductsModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImported={async (message) => {
            setImportOpen(false);
            setNotice(message);
            await load();
          }}
        />
      )}

      {canWrite && (
        <BulkPriceModal products={selectedProducts} open={bulkOpen} onClose={() => setBulkOpen(false)} onDone={handleBulkDone} />
      )}

      <Modal
        open={!!sellUnitsTarget}
        onClose={() => setSellUnitsTargetId(null)}
        title={sellUnitsTarget ? `Unités de vente — ${sellUnitsTarget.name}` : "Unités de vente"}
      >
        {sellUnitsTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Unité de stock : <span className="font-medium">{sellUnitsTarget.unit.name}</span> — prix de base{" "}
              {formatAmount(sellUnitsTarget.sellingPrice)} Ar / {sellUnitsTarget.unit.symbol ?? sellUnitsTarget.unit.name}
            </p>

            {sellUnitsTarget.sellUnits.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {sellUnitsTarget.sellUnits.map((su) => (
                  <li key={su.id} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span className="text-slate-700 dark:text-slate-300">
                      {su.unit.name} = {su.conversionFactor} {sellUnitsTarget.unit.symbol ?? sellUnitsTarget.unit.name} —{" "}
                      {formatAmount(su.sellingPrice)} Ar
                      {sellUnitsTarget.purchasePrice !== undefined && (
                        <span className="ml-2 text-xs">
                          (marge{" "}
                          <MarginValue
                            margin={sellUnitMargin(su.sellingPrice, sellUnitsTarget.purchasePrice, su.conversionFactor)}
                          />
                          )
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center">
                      <button
                        type="button"
                        onClick={() => handleSellUnitBarcode(su.id, su.barcode)}
                        className="mr-3 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                      >
                        {su.barcode ? `Code ${su.barcode}` : "Code-barres"}
                      </button>
                      <button onClick={() => handleDeleteSellUnit(su.id)} className="text-sm text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300">
                        Supprimer
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleAddSellUnit} className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
              <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                Ajouter une unité de vente
                <HelpTooltip text="Permet de vendre ce produit dans une autre unité que celle du stock (ex. vendre par boîte alors que le stock est suivi à la pièce), avec sa propre conversion et son propre prix. Le stock reste toujours suivi dans l'unité de base du produit." />
              </p>
              <Select
                label={
                  <span className="inline-flex items-center gap-1.5">
                    Unité
                    <HelpTooltip text="L'unité utilisée pour cette vente alternative (ex. boîte). Elle doit être différente de l'unité de stock du produit — créez-la d'abord depuis la page Unités si elle n'existe pas encore." />
                  </span>
                }
                required
                value={newSellUnit.unitId}
                onChange={(e) => setNewSellUnit({ ...newSellUnit, unitId: e.target.value })}
              >
                <option value="">Sélectionner…</option>
                {units
                  .filter((u) => u.id !== sellUnitsTarget.unitId)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </Select>
              <Input
                label={
                  <span className="inline-flex items-center gap-1.5">
                    {`Équivaut à combien de ${sellUnitsTarget.unit.symbol ?? sellUnitsTarget.unit.name} ?`}
                    <HelpTooltip text="Nombre d'unités de stock contenues dans une unité de vente. Ex. si le stock est suivi à la pièce et que la boîte en contient 10, indiquez 10 : vendre une boîte retirera alors 10 pièces du stock." />
                  </span>
                }
                type="number"
                min="1"
                required
                value={newSellUnit.conversionFactor}
                onChange={(e) => setNewSellUnit({ ...newSellUnit, conversionFactor: e.target.value })}
              />
              <AmountInput
                label={
                  <span className="inline-flex items-center gap-1.5">
                    Prix de vente pour cette unité
                    <HelpTooltip text="Prix facturé pour une unité de vente complète (ex. le prix de toute la boîte), indépendant du prix de l'unité de stock renseigné à la création du produit." />
                  </span>
                }
                required
                value={newSellUnit.sellingPrice}
                onChange={(e) => setNewSellUnit({ ...newSellUnit, sellingPrice: e.target.value })}
              />
              <Input
                label="Code-barres de cette unité (facultatif)"
                value={newSellUnit.barcode}
                inputMode="numeric"
                placeholder="Scannez ou tapez le code de la boîte…"
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                onChange={(e) => setNewSellUnit({ ...newSellUnit, barcode: e.target.value })}
              />
              {sellUnitsTarget.purchasePrice !== undefined && newSellUnit.conversionFactor !== "" && newSellUnit.sellingPrice !== "" && (
                <p className="-mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Coût d'achat :{" "}
                  {formatAmount(Number(sellUnitsTarget.purchasePrice) * Number(newSellUnit.conversionFactor))} Ar — marge :{" "}
                  <MarginValue
                    margin={sellUnitMargin(newSellUnit.sellingPrice, sellUnitsTarget.purchasePrice, newSellUnit.conversionFactor)}
                  />
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setSellUnitsTargetId(null)}>
                  Fermer
                </Button>
                <Button type="submit" disabled={sellUnitSaving}>
                  {sellUnitSaving ? "Enregistrement…" : "Ajouter"}
                </Button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
}

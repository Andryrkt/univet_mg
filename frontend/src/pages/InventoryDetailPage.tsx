import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { InventoryDetail, InventoryLine } from "../lib/types";
import { formatAmount } from "../lib/format";
import { normalizeText } from "../lib/search";
import {
  filterInventoryLines,
  inventoryStatusLabel,
  inventoryTotals,
  lineCost,
  lineDifference,
  lineExpected,
  type InventoryLineFilter,
} from "../lib/inventory";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { SearchInput } from "../components/ui/SearchInput";
import { TableContainer } from "../components/ui/TableContainer";
import { Pagination } from "../components/ui/Pagination";
import { useClientPagination } from "../hooks/useClientPagination";

type Draft = { counted: string; expiry: string };

const SAVE_DELAY_MS = 800;

// Saisie d'un inventaire : quantités comptées enregistrées automatiquement,
// écarts calculés sur le stock théorique actuel, puis validation.
export function InventoryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<InventoryDetail | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InventoryLineFilter>("all");
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const d = await api.get<InventoryDetail>(`/inventories/${id}`);
      setDetail(d);
      setDrafts(
        Object.fromEntries(
          d.lines.map((l) => [
            l.productId,
            { counted: l.countedQuantity === null ? "" : String(l.countedQuantity), expiry: l.expiryDate ? l.expiryDate.slice(0, 10) : "" },
          ])
        )
      );
      setDirty(new Set());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const editable = detail?.status === "DRAFT";
  const validated = detail?.status === "VALIDATED";

  // Lignes avec les saisies en cours (source des écarts et des totaux affichés).
  const lines: InventoryLine[] = useMemo(
    () =>
      (detail?.lines ?? []).map((l) => {
        const d = drafts[l.productId];
        if (!d || !editable) return l;
        return { ...l, countedQuantity: d.counted === "" ? null : Number(d.counted), expiryDate: d.expiry || null };
      }),
    [detail, drafts, editable]
  );

  // Liste affichée recalculée seulement quand le filtre ou la recherche change :
  // une ligne ne disparaît pas de « Non comptés » pendant qu'on la saisit.
  useEffect(() => {
    const q = normalizeText(search.trim());
    const matching = filterInventoryLines(lines, filter, !!validated).filter(
      (l) => !q || [l.product.name, l.product.sku ?? "", l.product.category.name].some((v) => normalizeText(v).includes(q))
    );
    setVisibleIds(matching.map((l) => l.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, search, detail]);

  const byId = new Map(lines.map((l) => [l.id, l]));
  const visibleLines = visibleIds.map((lid) => byId.get(lid)).filter((l): l is InventoryLine => !!l);
  const { page, setPage, total, totalPages, pageItems } = useClientPagination(visibleLines, `${filter}|${search}`, 50);
  const totals = inventoryTotals(lines, !!validated);

  const save = useCallback(async () => {
    if (!id || dirty.size === 0) return true;
    const ids = [...dirty];
    setSaveState("saving");
    try {
      await api.patch(`/inventories/${id}`, {
        lines: ids.map((productId) => ({
          productId,
          countedQuantity: drafts[productId].counted === "" ? null : Number(drafts[productId].counted),
          expiryDate: drafts[productId].expiry || null,
        })),
      });
      setDirty((prev) => {
        const next = new Set(prev);
        ids.forEach((pid) => next.delete(pid));
        return next;
      });
      setSaveState("saved");
      return true;
    } catch (e) {
      setSaveState("error");
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
      return false;
    }
  }, [id, dirty, drafts]);

  // Enregistrement automatique peu après la dernière saisie.
  useEffect(() => {
    if (dirty.size === 0) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(save, SAVE_DELAY_MS);
    return () => clearTimeout(saveTimer.current);
  }, [dirty, drafts, save]);

  function setDraft(productId: string, patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [productId]: { ...prev[productId], ...patch } }));
    setDirty((prev) => new Set(prev).add(productId));
    setError(null);
  }

  // Entrée : passe à la quantité du produit suivant (comptage au clavier).
  function focusNext(e: KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const next = document.querySelector<HTMLInputElement>(`[data-count-index="${index + 1}"]`);
    next?.focus();
    next?.select();
  }

  async function validate() {
    if (!id) return;
    setBusy(true);
    setError(null);
    clearTimeout(saveTimer.current);
    if (!(await save())) {
      setBusy(false);
      return;
    }
    try {
      const r = await api.post<{ counted: number; adjusted: number; surplusValue: number; shortageValue: number }>(
        `/inventories/${id}/validate`
      );
      setConfirming(false);
      setResult(
        `Inventaire validé : ${r.counted} produit${r.counted > 1 ? "s" : ""} compté${r.counted > 1 ? "s" : ""}, ${r.adjusted} stock${
          r.adjusted > 1 ? "s" : ""
        } corrigé${r.adjusted > 1 ? "s" : ""} (surplus ${formatAmount(r.surplusValue)} Ar, manques ${formatAmount(r.shortageValue)} Ar).`
      );
      setLoading(true);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de la validation");
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  async function cancelInventory() {
    if (!id || !confirm("Annuler cet inventaire ? Les quantités saisies seront abandonnées ; le stock ne change pas.")) return;
    clearTimeout(saveTimer.current);
    try {
      await api.delete(`/inventories/${id}`);
      navigate("/inventaires");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de l'annulation");
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;
  if (!detail) return <p className="text-red-600 dark:text-red-400">{error ?? "Inventaire introuvable"}</p>;

  const net = totals.surplusValue - totals.shortageValue;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/inventaires" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
            ← Inventaires
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
            Inventaire — {detail.location.name}
            <span className="ml-2 align-middle text-sm font-normal text-slate-500 dark:text-slate-400">
              {inventoryStatusLabel[detail.status]}
            </span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {detail.category ? `Catégorie ${detail.category.name} (sous-catégories comprises)` : "Tous les produits"} · ouvert le{" "}
            {new Date(detail.createdAt).toLocaleDateString("fr-FR")} par {detail.createdBy.name}
            {detail.validatedAt && detail.validatedBy
              ? ` · validé le ${new Date(detail.validatedAt).toLocaleString("fr-FR")} par ${detail.validatedBy.name}`
              : ""}
            {detail.note ? ` · ${detail.note}` : ""}
          </p>
        </div>
        {editable && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 dark:text-slate-500" aria-live="polite">
              {saveState === "saving" || dirty.size > 0 ? "Enregistrement…" : saveState === "saved" ? "Enregistré" : ""}
            </span>
            <Button variant="secondary" onClick={cancelInventory}>
              Annuler l'inventaire
            </Button>
            <Button data-tour="inventory-validate" onClick={() => setConfirming(true)} disabled={totals.counted === 0}>
              Valider…
            </Button>
          </div>
        )}
      </div>

      {editable && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          Comptez tout ce qui est physiquement présent, périmés compris. Le « stock théorique » est celui du moment : une vente pendant le
          comptage le fait bouger. Validez juste après le comptage, idéalement sans vente en cours. Les produits non comptés ne
          changent pas.
        </p>
      )}

      {result && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{result}</p>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}

      <div data-tour="inventory-totals" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Total label="Comptés" value={`${totals.counted} / ${totals.lines}`} />
        <Total label="Écarts" value={String(totals.withDifference)} />
        <Total
          label="Surplus / manques"
          value={`+${totals.surplusQuantity} / −${totals.shortageQuantity}`}
          sub={`+${formatAmount(totals.surplusValue)} / −${formatAmount(totals.shortageValue)} Ar`}
        />
        <Total
          label="Valeur nette des écarts"
          value={`${formatAmount(net)} Ar`}
          tone={net < 0 ? "bad" : undefined}
          sub="au prix d'achat"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher un produit…" className="max-w-sm" />
        <div data-tour="inventory-filter" className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm dark:bg-slate-800">
          {(
            [
              ["all", "Tous"],
              ["uncounted", "Non comptés"],
              ["counted", "Comptés"],
              ["difference", "Écarts"],
            ] as [InventoryLineFilter, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`rounded-md px-2.5 py-1 ${
                filter === value
                  ? "bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <TableContainer scrollKey={page}>
        <table data-tour="inventory-table" className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Produit</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  {validated ? "Stock à la validation" : "Stock théorique"}
                  <HelpTooltip text="Quantité enregistrée dans l'application à cet emplacement, périmés compris." />
                </span>
              </th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Compté</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Écart</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Valeur</th>
              {editable && (
                <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    Péremption du surplus
                    <HelpTooltip text="Pour un surplus (plus compté que prévu), la date de péremption du lot trouvé. Obligatoire pour les produits qui l'exigent ; sinon le surplus est enregistré sans date." />
                  </span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {pageItems.length === 0 && (
              <tr>
                <td colSpan={editable ? 6 : 5} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  Aucun produit
                </td>
              </tr>
            )}
            {pageItems.map((l, i) => {
              const diff = lineDifference(l, !!validated);
              const unit = l.product.unit.symbol ?? l.product.unit.name;
              const draft = drafts[l.productId];
              return (
                <tr key={l.id} className={!l.product.isActive ? "text-slate-400 dark:text-slate-500" : "text-slate-700 dark:text-slate-300"}>
                  <td className="px-4 py-2">
                    <Link to={`/produits/${l.productId}`} className="hover:underline">
                      {l.product.name}
                    </Link>
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      {l.product.category.code} · {unit}
                      {!l.product.isActive ? " · désactivé" : ""}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    {lineExpected(l, !!validated)}
                    {!validated && l.currentExpiredQuantity > 0 && (
                      <span className="block text-xs text-red-600 dark:text-red-400">dont {l.currentExpiredQuantity} périmés</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {editable ? (
                      <input
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        data-count-index={i}
                        value={draft?.counted ?? ""}
                        onChange={(e) => setDraft(l.productId, { counted: e.target.value.replace(/[^\d]/g, "") })}
                        onKeyDown={(e) => focusNext(e, i)}
                        aria-label={`Quantité comptée de ${l.product.name}`}
                        className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    ) : (
                      (l.countedQuantity ?? <span className="text-slate-400 dark:text-slate-500">non compté</span>)
                    )}
                  </td>
                  <td
                    className={`px-4 py-2 text-right font-medium ${
                      diff === null || diff === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : diff > 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {diff === null ? "—" : diff > 0 ? `+${diff}` : diff}
                  </td>
                  <td className="px-4 py-2 text-right">{diff ? formatAmount(diff * lineCost(l, !!validated)) : "—"}</td>
                  {editable && (
                    <td className="px-4 py-2">
                      {diff !== null && diff > 0 && (
                        <input
                          type="date"
                          value={draft?.expiry ?? ""}
                          onChange={(e) => setDraft(l.productId, { expiry: e.target.value })}
                          aria-label={`Péremption du surplus de ${l.product.name}`}
                          className={`rounded-lg border bg-white px-2 py-1 text-sm text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-slate-100 ${
                            l.product.expiryRequired && !draft?.expiry
                              ? "border-red-400 dark:border-red-500"
                              : "border-slate-300 dark:border-slate-700"
                          }`}
                        />
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableContainer>
      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />

      <Modal open={confirming} onClose={() => setConfirming(false)} title="Valider l'inventaire">
        <div className="space-y-3 text-sm">
          <p>
            {totals.counted} produit{totals.counted > 1 ? "s" : ""} compté{totals.counted > 1 ? "s" : ""} sur {totals.lines}.{" "}
            {totals.withDifference} écart{totals.withDifference > 1 ? "s" : ""} : surplus de {totals.surplusQuantity} (
            {formatAmount(totals.surplusValue)} Ar), manques de {totals.shortageQuantity} ({formatAmount(totals.shortageValue)} Ar).
          </p>
          <p>
            Le stock de chaque produit compté sera remplacé par la quantité comptée. Les manques sont retirés des lots qui périment le plus
            tôt (périmés d'abord). Les {totals.lines - totals.counted} produits non comptés ne changent pas. Cette opération ne peut pas
            être annulée.
          </p>
          {totals.missingExpiry > 0 && (
            <p className="font-medium text-red-600 dark:text-red-400">
              {totals.missingExpiry} surplus sans date de péremption alors qu'elle est obligatoire : complétez-les avant de valider.
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Retour
            </Button>
            <Button onClick={validate} disabled={busy || totals.missingExpiry > 0}>
              {busy ? "Validation…" : "Valider et corriger le stock"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Total({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`text-lg font-semibold ${tone === "bad" ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-slate-100"}`}>{value}</p>
      {sub && <p className="text-xs text-slate-500 dark:text-slate-400">{sub}</p>}
    </div>
  );
}

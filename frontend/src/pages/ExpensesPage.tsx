import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { CashSession, Expense, ExpenseCategory, Location, Paginated } from "../lib/types";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { AmountInput } from "../components/ui/AmountInput";
import { Select } from "../components/ui/Select";
import { SearchInput } from "../components/ui/SearchInput";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { Pagination } from "../components/ui/Pagination";
import { formatAmount } from "../lib/format";
import { TableContainer } from "../components/ui/TableContainer";
import { Modal } from "../components/ui/Modal";
import { useAuth } from "../context/AuthContext";

// Jour local (AAAA-MM-JJ) d'une date, pour la règle « le jour même ».
function localDay(date: string | Date): string {
  return new Date(date).toLocaleDateString("sv-SE");
}

const PAGE_SIZE = 25;

const emptyForm = { categoryId: "", locationId: "", amount: "", method: "CASH" as "CASH" | "OTHER", note: "" };

export function ExpensesPage() {
  const { user } = useAuth();
  const isManager = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [cancelTarget, setCancelTarget] = useState<Expense | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  // Caisse de l'emplacement choisi : une dépense en espèces exige qu'elle soit
  // ouverte et ne peut dépasser les espèces théoriquement dans le tiroir.
  // null = inconnu (chargement ou erreur : le serveur vérifie de toute façon).
  const [cash, setCash] = useState<{ open: boolean; available: number } | null>(null);
  const [cashReload, setCashReload] = useState(0);

  async function loadExpenses() {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (debouncedSearch) params.set("search", debouncedSearch);
    const data = await api.get<Paginated<Expense>>(`/expenses?${params.toString()}`);
    setExpenses(data.items);
    setTotal(data.total);
    setTotalPages(data.totalPages);
  }

  async function load() {
    try {
      const [c, l] = await Promise.all([
        api.get<ExpenseCategory[]>("/expense-categories"),
        api.get<Location[]>("/locations"),
      ]);
      setCategories(c);
      const activeLocations = l.filter((loc) => loc.isActive);
      setLocations(activeLocations);
      setForm((prev) => ({ ...prev, locationId: prev.locationId || activeLocations[0]?.id || "" }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  useEffect(() => {
    loadExpenses().catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch]);

  useEffect(() => {
    setCash(null);
    if (!form.locationId) return;
    let cancelled = false;
    api
      .get<CashSession[]>(`/cash-sessions?locationId=${encodeURIComponent(form.locationId)}&status=open`)
      .then((sessions) => {
        if (cancelled) return;
        const s = sessions[0];
        setCash(
          s
            ? {
                open: true,
                available:
                  Number(s.openingAmount) + Number(s.liveCashCollected ?? 0) - Number(s.liveCashExpenses ?? 0),
              }
            : { open: false, available: 0 }
        );
      })
      .catch(() => {
        if (!cancelled) setCash(null);
      });
    return () => {
      cancelled = true;
    };
  }, [form.locationId, cashReload]);

  const isCash = form.method === "CASH";
  const cashClosed = isCash && cash?.open === false;
  const overCash = isCash && cash?.open === true && Number(form.amount) > cash.available;
  const locationName = locations.find((l) => l.id === form.locationId)?.name;

  // Admin/Modérateur : toujours. Vendeur : sa dépense, le jour même (le
  // serveur vérifie aussi que la caisse n'est pas clôturée).
  function canCancel(e: Expense): boolean {
    if (e.cancelledAt) return false;
    if (isManager) return true;
    return e.createdBy.id === user?.id && localDay(e.createdAt) === localDay(new Date());
  }

  function openCancel(e: Expense) {
    setCancelTarget(e);
    setCancelReason("");
    setCancelError(null);
  }

  async function confirmCancel(ev: FormEvent) {
    ev.preventDefault();
    if (!cancelTarget) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await api.post<{ ok: boolean; closedSession: boolean }>(`/expenses/${cancelTarget.id}/cancel`, {
        reason: cancelReason,
        tzOffset: new Date().getTimezoneOffset(),
      });
      setNotice(
        res.closedSession
          ? "Dépense annulée. Sa caisse était déjà clôturée : la clôture n'a pas été modifiée (l'écart constaté reste tel quel)."
          : "Dépense annulée : elle ne compte plus dans la caisse ni dans le tableau de bord."
      );
      setCancelTarget(null);
      setCashReload((n) => n + 1);
      await loadExpenses();
    } catch (e) {
      setCancelError(e instanceof ApiError ? e.message : "Erreur lors de l'annulation");
    } finally {
      setCancelling(false);
    }
  }

  async function handleCreateCategory(rawName: string) {
    const name = rawName.trim();
    if (!name) return;
    const existing = categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setForm((f) => ({ ...f, categoryId: existing.id }));
      return;
    }
    try {
      const created = await api.post<ExpenseCategory>("/expense-categories", { name });
      setCategories((prev) => [...prev, created]);
      setForm((f) => ({ ...f, categoryId: created.id }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de création de la catégorie");
      throw e;
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post("/expenses", {
        categoryId: form.categoryId,
        locationId: form.locationId,
        amount: Number(form.amount),
        method: form.method,
        note: form.note || null,
      });
      setForm((prev) => ({ ...emptyForm, locationId: prev.locationId }));
      setPage(1);
      await loadExpenses();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setCashReload((n) => n + 1);
      setSaving(false);
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1.5">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Dépenses</h1>
        <HelpTooltip text="Enregistrez chaque sortie d'argent du cabinet. Une dépense en espèces est automatiquement déduite du montant théorique de la caisse à sa prochaine clôture ; une dépense par un autre moyen (virement, Mvola…) est seulement enregistrée pour le suivi comptable." />
      </div>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {notice && (
        <p className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
          {notice}
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer" className="ml-3">
            ✕
          </button>
        </p>
      )}

      <form data-tour="expense-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:grid-cols-2">
        <Select
          label={
            <span className="inline-flex items-center gap-1.5">
              Catégorie
              <HelpTooltip text="Tapez le nom d'une catégorie existante pour la sélectionner. Si elle n'existe pas encore, tapez son nom puis cliquez sur « + Créer » pour l'ajouter directement, sans quitter ce formulaire." />
            </span>
          }
          required
          value={form.categoryId}
          onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
          onCreate={handleCreateCategory}
          createLabel={(q) => `+ Créer la catégorie « ${q} »`}
        >
          <option value="">Sélectionner…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select
          label="Emplacement"
          required
          value={form.locationId}
          onChange={(e) => setForm({ ...form, locationId: e.target.value })}
        >
          <option value="">Sélectionner…</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
        <AmountInput label="Montant" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            Mode de paiement
            <HelpTooltip text="« Espèces » : l'argent sort du tiroir de la caisse, qui doit être ouverte à cet emplacement ; la dépense y est rattachée et ne peut pas dépasser les espèces disponibles. « Autre » (virement, Mvola…) est seulement enregistré pour le suivi comptable, sans effet sur la caisse." />
          </label>
          <div className="flex gap-4 pt-1.5 text-sm text-slate-700 dark:text-slate-300">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="expenseMethod"
                checked={form.method === "CASH"}
                onChange={() => setForm({ ...form, method: "CASH" })}
              />
              Espèces
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="expenseMethod"
                checked={form.method === "OTHER"}
                onChange={() => setForm({ ...form, method: "OTHER" })}
              />
              Autre (virement, Mvola…)
            </label>
          </div>
          {isCash && cash?.open === true && (
            <p data-tour="expense-cash" className={`text-xs ${overCash ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>
              Espèces disponibles en caisse : {formatAmount(Math.max(0, cash.available))}
              {overCash && " — montant supérieur, réglez par un autre moyen ou vérifiez la caisse."}
            </p>
          )}
        </div>
        {cashClosed && (
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <span>
              La caisse n'est pas ouverte{locationName ? ` pour « ${locationName} »` : ""}. Ouvrez-la pour payer en espèces, ou
              choisissez « Autre » pour un virement ou un Mvola.
            </span>
            <Link
              to="/caisse"
              className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
            >
              Ouvrir la caisse
            </Link>
          </div>
        )}
        <Input
          label="Note (optionnel)"
          className="sm:col-span-2"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
        />
        <div className="sm:col-span-2 flex justify-end">
          <Button type="submit" disabled={saving || cashClosed || overCash}>
            {saving ? "Enregistrement…" : "Enregistrer la dépense"}
          </Button>
        </div>
      </form>

      <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par catégorie, emplacement, note…" className="max-w-sm" />

      <TableContainer scrollKey={page}>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Date</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Catégorie</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Emplacement</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Mode</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Note</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Montant</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Par</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {expenses.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  {search ? "Aucun résultat" : "Aucune dépense. Utilisez le formulaire ci-dessus pour en enregistrer une."}
                </td>
              </tr>
            ) : (
              expenses.map((e) => (
                <tr
                  key={e.id}
                  className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${e.cancelledAt ? "opacity-50" : ""}`}
                >
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                    {new Date(e.date).toLocaleString()}
                    {e.cancelledAt && (
                      <span
                        className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300"
                        title={`Annulée le ${new Date(e.cancelledAt).toLocaleString()}${e.cancelledBy ? ` par ${e.cancelledBy.name}` : ""}${
                          e.cancelReason ? ` : ${e.cancelReason}` : ""
                        }`}
                      >
                        Annulée
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{e.category.name}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{e.location.name}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{e.method === "CASH" ? "Espèces" : "Autre"}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                    {e.note ?? "—"}
                    {e.cancelledAt && (
                      <span className="block text-xs text-red-600 dark:text-red-400">
                        Annulée{e.cancelledBy ? ` par ${e.cancelledBy.name}` : ""}
                        {e.cancelReason ? ` : ${e.cancelReason}` : ""}
                      </span>
                    )}
                  </td>
                  <td
                    className={`px-4 py-2 text-right font-medium text-slate-900 dark:text-slate-100 ${e.cancelledAt ? "line-through" : ""}`}
                  >
                    {formatAmount(e.amount)} Ar
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{e.createdBy.name}</td>
                  <td className="px-4 py-2 text-right">
                    {canCancel(e) && (
                      <button
                        type="button"
                        data-tour="expense-cancel"
                        onClick={() => openCancel(e)}
                        className="text-sm text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                      >
                        Annuler
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />

      <Modal open={!!cancelTarget} onClose={() => setCancelTarget(null)} title="Annuler la dépense">
        {cancelTarget && (
          <form onSubmit={confirmCancel} className="space-y-3 text-sm">
            <p>
              {cancelTarget.category.name} — <span className="font-medium">{formatAmount(cancelTarget.amount)} Ar</span> (
              {cancelTarget.method === "CASH" ? "espèces" : "autre"}, {cancelTarget.location.name}, {new Date(cancelTarget.date).toLocaleString()})
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              La dépense reste dans la liste, barrée, mais ne compte plus dans la caisse ni dans le tableau de bord. Si sa caisse est déjà
              clôturée, la clôture n'est pas modifiée. L'annulation est définitive.
            </p>
            <Input
              label="Motif"
              required
              autoFocus
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="ex. saisie en double, mauvais montant…"
            />
            {cancelError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-500/10 dark:text-red-300">{cancelError}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCancelTarget(null)}>
                Retour
              </Button>
              <Button type="submit" variant="danger" disabled={cancelling || !cancelReason.trim()}>
                {cancelling ? "Annulation…" : "Annuler la dépense"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

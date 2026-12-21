import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../lib/api";
import type { ExpenseCategory } from "../lib/types";
import { formatAmount } from "../lib/format";
import { monthLabel } from "../lib/expense-report";
import { orderedCategories } from "../lib/expense-categories";
import { normalizeText } from "../lib/search";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Select } from "../components/ui/Select";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { IconButton } from "../components/ui/IconButton";
import { SearchInput } from "../components/ui/SearchInput";
import { TableContainer } from "../components/ui/TableContainer";
import { BanIcon, PencilIcon, PlusIcon, RotateCcwIcon, TrashIcon } from "../components/ui/icons";

type Form = { name: string; parentId: string; monthlyBudget: string };
const EMPTY_FORM: Form = { name: "", parentId: "", monthlyBudget: "" };

const DESCRIPTION =
  "Classez vos dépenses (loyer, salaires, transport, fournitures…), avec des sous-catégories si besoin (par exemple Charges › Électricité). Le tableau montre le nombre et le total des dépenses du mois en cours ; le total d'une catégorie principale inclut ses sous-catégories. Une catégorie déjà utilisée ne peut pas être supprimée : désactivez-la, elle n'est plus proposée pour les nouvelles dépenses mais l'historique reste intact.";

export function ExpenseCategoriesPage() {
  const { user } = useAuth();
  const canWrite = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const q = new URLSearchParams({ stats: "1", tzOffset: String(new Date().getTimezoneOffset()) });
      setCategories(await api.get<ExpenseCategory[]>(`/expense-categories?${q}`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const month = categories[0]?.stats?.month;
  const inactiveCount = categories.filter((c) => c.isActive === false).length;

  // Une catégorie principale cumule ses sous-catégories.
  const totals = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const c of categories) {
      const own = { count: c.stats?.monthCount ?? 0, total: c.stats?.monthTotal ?? 0 };
      for (const id of [c.id, c.parentId].filter((x): x is string => !!x)) {
        const t = map.get(id) ?? { count: 0, total: 0 };
        map.set(id, { count: t.count + own.count, total: t.total + own.total });
      }
    }
    return map;
  }, [categories]);

  const rows = useMemo(() => {
    const q = normalizeText(search.trim());
    const ordered = orderedCategories(categories, { onlyActive: !showInactive });
    if (!q) return ordered;
    return ordered.filter(
      (c) =>
        normalizeText(c.name).includes(q) ||
        (c.parent && normalizeText(c.parent.name).includes(q)) ||
        // une catégorie principale reste affichée si l'une de ses sous-catégories correspond
        ordered.some((child) => child.parentId === c.id && normalizeText(child.name).includes(q)),
    );
  }, [categories, search, showInactive]);

  const monthTotal = categories.reduce((sum, c) => sum + (c.stats?.monthTotal ?? 0), 0);
  const monthCount = categories.reduce((sum, c) => sum + (c.stats?.monthCount ?? 0), 0);

  // Catégories principales proposées comme parent : actives, sans la
  // catégorie modifiée ; une catégorie qui a des sous-catégories reste principale.
  const parentOptions = orderedCategories(
    categories.filter((c) => !c.parentId && c.id !== editing?.id),
    { onlyActive: true, keepId: editing?.parentId ?? undefined },
  );
  const editingHasChildren = (editing?.stats?.childrenCount ?? 0) > 0;

  function openCreate(parentId = "") {
    setEditing(null);
    setForm({ ...EMPTY_FORM, parentId });
    setError(null);
    setModalOpen(true);
  }

  function openEdit(c: ExpenseCategory) {
    setEditing(c);
    setForm({ name: c.name, parentId: c.parentId ?? "", monthlyBudget: c.monthlyBudget ? String(Number(c.monthlyBudget)) : "" });
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body = { name: form.name, parentId: form.parentId || null, monthlyBudget: form.monthlyBudget };
      if (editing) await api.patch(`/expense-categories/${editing.id}`, body);
      else await api.post("/expense-categories", body);
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(c: ExpenseCategory) {
    const deactivate = c.isActive !== false;
    if (
      deactivate &&
      !confirm(
        `Désactiver « ${c.name} » ? Elle ne sera plus proposée pour les nouvelles dépenses ni les dépenses récurrentes ; les dépenses existantes ne changent pas.`,
      )
    )
      return;
    setError(null);
    try {
      await api.patch(`/expense-categories/${c.id}`, { isActive: !deactivate });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur d'enregistrement");
    }
  }

  async function handleDelete(c: ExpenseCategory) {
    if (!confirm(`Supprimer définitivement « ${c.name} » ?`)) return;
    setError(null);
    try {
      await api.delete(`/expense-categories/${c.id}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur de suppression");
    }
  }

  const colSpan = canWrite ? 6 : 5;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Catégories de dépenses</h1>
          <HelpTooltip text={DESCRIPTION} />
        </div>
        {canWrite && (
          <Button data-tour="add" onClick={() => openCreate()}>
            <PlusIcon className="mr-1.5 h-4 w-4" />
            Ajouter
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} className="max-w-sm" />
        {inactiveCount > 0 && (
          <label data-tour="show-inactive" className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="rounded border-slate-300 dark:border-slate-700" />
            Afficher les désactivées ({inactiveCount})
          </label>
        )}
        {month && (
          <p className="ml-auto text-sm text-slate-500 dark:text-slate-400">
            {monthLabel(month)} : {monthCount} dépense{monthCount > 1 ? "s" : ""} · <span className="font-medium text-slate-700 dark:text-slate-200">{formatAmount(monthTotal)} Ar</span>
          </p>
        )}
      </div>

      {error && !modalOpen && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <TableContainer>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Nom</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Dépenses du mois</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Total du mois</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Budget mensuel</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Statut</th>
              {canWrite && <th className="px-4 py-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={colSpan} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  Chargement…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  {search ? "Aucun résultat" : "Aucune catégorie"}
                </td>
              </tr>
            ) : (
              rows.map((c) => {
                const isChild = !!c.parentId;
                const inactive = c.isActive === false;
                const t = totals.get(c.id) ?? { count: 0, total: 0 };
                const hasChildren = (c.stats?.childrenCount ?? 0) > 0;
                const used = (c.stats?.expenseCount ?? 0) + (c.stats?.recurringCount ?? 0) + (c.stats?.childrenCount ?? 0) > 0;
                return (
                  <tr key={c.id} className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${inactive ? "opacity-60" : ""}`}>
                    <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                      <span className={isChild ? "pl-6 text-slate-600 dark:text-slate-400" : "font-medium text-slate-900 dark:text-slate-100"}>
                        {isChild && <span className="mr-1.5 text-slate-400 dark:text-slate-500">↳</span>}
                        {c.name}
                      </span>
                      {hasChildren && (
                        <span className="ml-2 text-xs text-slate-400 dark:text-slate-500">
                          {c.stats?.childrenCount} sous-catégorie{(c.stats?.childrenCount ?? 0) > 1 ? "s" : ""}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{t.count || "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {t.total ? `${formatAmount(t.total)} Ar` : "—"}
                      {hasChildren && (c.stats?.monthTotal ?? 0) > 0 && (
                        <div className="text-xs text-slate-400 dark:text-slate-500">dont {formatAmount(c.stats?.monthTotal ?? 0)} Ar en direct</div>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {c.monthlyBudget ? `${formatAmount(c.monthlyBudget)} Ar` : "—"}
                    </td>
                    <td className="px-4 py-2">
                      {inactive ? (
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs text-slate-600 dark:text-slate-400">Désactivée</span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700 dark:text-emerald-300">Active</span>
                      )}
                    </td>
                    {canWrite && (
                      <td className="px-4 py-2">
                        <div data-tour="row-actions" className="flex items-center justify-end gap-0.5">
                          {!isChild && !inactive && (
                            <IconButton label="Ajouter une sous-catégorie" onClick={() => openCreate(c.id)}>
                              <PlusIcon />
                            </IconButton>
                          )}
                          <IconButton label="Modifier" onClick={() => openEdit(c)}>
                            <PencilIcon />
                          </IconButton>
                          <IconButton label={inactive ? "Réactiver" : "Désactiver"} onClick={() => toggleActive(c)}>
                            {inactive ? <RotateCcwIcon /> : <BanIcon />}
                          </IconButton>
                          <IconButton
                            label={used ? "Catégorie utilisée : désactivez-la plutôt" : "Supprimer"}
                            variant="danger"
                            disabled={used}
                            onClick={() => handleDelete(c)}
                          >
                            <TrashIcon />
                          </IconButton>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableContainer>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Modifier « ${editing.name} »` : form.parentId ? "Nouvelle sous-catégorie" : "Nouvelle catégorie"}>
        <form onSubmit={handleSubmit} className="space-y-3">
          {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
          <Input label="Nom" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          {editingHasChildren ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Cette catégorie a des sous-catégories : elle reste une catégorie principale.</p>
          ) : (
            <Select
              label={
                <span className="inline-flex items-center gap-1.5">
                  Catégorie principale
                  <HelpTooltip text="Laissez « Aucune » pour une catégorie principale. Une sous-catégorie s'affiche « Principale › Sous-catégorie » et son montant compte aussi dans le total de sa catégorie principale. Un seul niveau de sous-catégories." />
                </span>
              }
              value={form.parentId}
              onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}
            >
              <option value="">Aucune (catégorie principale)</option>
              {parentOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
          <Input
            label={
              <span className="inline-flex items-center gap-1.5">
                Budget mensuel (Ar, optionnel)
                <HelpTooltip text="Montant à ne pas dépasser chaque mois pour cette catégorie, tous emplacements confondus. Le rapport des dépenses affiche une jauge ; le tableau de bord et le formulaire de dépense alertent à 80 % et en cas de dépassement. Laissez vide pour ne pas suivre de budget." />
              </span>
            }
            type="number"
            min={0}
            placeholder="Aucun budget"
            value={form.monthlyBudget}
            onChange={(e) => setForm((f) => ({ ...f, monthlyBudget: e.target.value }))}
          />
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
    </div>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { ExpenseCategory, Location, RecurringExpense } from "../lib/types";
import { formatAmount } from "../lib/format";
import { categoryLabel, orderedCategories } from "../lib/expense-categories";
import { GLOBAL_LOCATION, GLOBAL_LOCATION_LABEL } from "../lib/expense-location";
import { monthLabel } from "../lib/expense-report";
import { payeeFields, payeeValue } from "../lib/payee";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { AmountInput } from "../components/ui/AmountInput";
import { Select } from "../components/ui/Select";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { TableContainer } from "../components/ui/TableContainer";
import { PayeeSelect } from "../components/expenses/PayeeSelect";

const currentMonth = () => new Date().toLocaleDateString("sv-SE").slice(0, 7);

const emptyForm = {
  name: "",
  categoryId: "",
  locationId: "",
  amount: "",
  method: "CASH" as "CASH" | "OTHER",
  payee: "",
  note: "",
  dayOfMonth: "1",
  startMonth: "",
  isActive: true,
};

// Modèles de dépenses mensuelles (Admin/Modérateur) : chaque mois, à partir du
// jour prévu, la page Dépenses propose de les enregistrer.
export function RecurringExpensesPage() {
  const [items, setItems] = useState<RecurringExpense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function load() {
    try {
      const [r, c, l] = await Promise.all([
        api.get<RecurringExpense[]>("/recurring-expenses"),
        api.get<ExpenseCategory[]>("/expense-categories"),
        api.get<Location[]>("/locations"),
      ]);
      setItems(r);
      setCategories(c);
      setLocations(l);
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
    setForm({ ...emptyForm, locationId: locations.find((l) => l.isActive)?.id ?? "", startMonth: currentMonth() });
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(r: RecurringExpense) {
    setEditing(r);
    setForm({
      name: r.name,
      categoryId: r.categoryId,
      locationId: r.locationId ?? GLOBAL_LOCATION,
      amount: String(Number(r.amount)),
      method: r.method,
      payee: payeeValue(r.supplierId, r.payeeName),
      note: r.note ?? "",
      dayOfMonth: String(r.dayOfMonth),
      startMonth: r.startMonth,
      isActive: r.isActive,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const body = {
      name: form.name,
      categoryId: form.categoryId,
      locationId: form.locationId,
      amount: Number(form.amount),
      method: form.method,
      ...payeeFields(form.payee),
      note: form.note,
      dayOfMonth: Number(form.dayOfMonth),
      startMonth: form.startMonth || undefined,
      isActive: form.isActive,
      tzOffset: new Date().getTimezoneOffset(),
    };
    try {
      if (editing) await api.patch(`/recurring-expenses/${editing.id}`, body);
      else await api.post("/recurring-expenses", body);
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(r: RecurringExpense) {
    setError(null);
    try {
      await api.patch(`/recurring-expenses/${r.id}`, { isActive: !r.isActive });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    }
  }

  async function remove(r: RecurringExpense) {
    if (!confirm(`Supprimer le modèle « ${r.name} » ? Les dépenses déjà enregistrées sont conservées.`)) return;
    setError(null);
    try {
      await api.delete(`/recurring-expenses/${r.id}`);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de suppression");
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Dépenses récurrentes</h1>
          <HelpTooltip text="Loyer, salaires, abonnements… Chaque mois, à partir du jour prévu, la page Dépenses (et le tableau de bord) rappelle de les enregistrer : un clic préremplit le formulaire, le montant reste modifiable. Rien n'est enregistré automatiquement." />
        </div>
        <div className="flex items-center gap-3">
          <Link to="/depenses" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
            ← Dépenses
          </Link>
          <Button type="button" data-tour="recurring-add" onClick={openCreate}>
            Nouvelle dépense récurrente
          </Button>
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}

      <TableContainer>
        <table data-tour="recurring-table" className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              {["Nom", "Catégorie", "Bénéficiaire", "Emplacement", "Mode", "Montant", "Chaque mois", "Depuis", ""].map((h, i) => (
                <th
                  key={i}
                  className={`px-4 py-2 font-medium text-slate-600 dark:text-slate-400 ${h === "Montant" ? "text-right" : "text-left"}`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  Aucune dépense récurrente. Ajoutez le loyer, les salaires ou les abonnements pour être prévenu chaque mois.
                </td>
              </tr>
            ) : (
              items.map((r) => (
                <tr key={r.id} className={r.isActive ? "" : "opacity-50"}>
                  <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">
                    {r.name}
                    {!r.isActive && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        Désactivée
                      </span>
                    )}
                    {r.note && <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">{r.note}</span>}
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{categoryLabel(r.category)}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{r.supplier?.name ?? r.payeeName ?? "—"}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{r.location ? r.location.name : <span className="italic text-slate-500 dark:text-slate-400">{GLOBAL_LOCATION_LABEL}</span>}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{r.method === "CASH" ? "Espèces" : "Autre"}</td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums text-slate-900 dark:text-slate-100">{formatAmount(r.amount)} Ar</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">le {r.dayOfMonth}</td>
                  <td className="px-4 py-2 capitalize text-slate-700 dark:text-slate-300">{monthLabel(r.startMonth)}</td>
                  <td className="space-x-3 whitespace-nowrap px-4 py-2 text-right">
                    <button type="button" onClick={() => openEdit(r)} className="text-sm text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100">
                      Modifier
                    </button>
                    <button type="button" onClick={() => toggleActive(r)} className="text-sm text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100">
                      {r.isActive ? "Désactiver" : "Réactiver"}
                    </button>
                    <button type="button" onClick={() => remove(r)} className="text-sm text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300">
                      Supprimer
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Modifier la dépense récurrente" : "Nouvelle dépense récurrente"} wide>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Nom"
            required
            placeholder="Loyer du cabinet, salaire de…, abonnement…"
            className="sm:col-span-2"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Select label="Catégorie" required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
            <option value="">Sélectionner…</option>
            {orderedCategories(categories, { onlyActive: true, keepId: form.categoryId }).map((c) => (
              <option key={c.id} value={c.id}>
                {categoryLabel(c)}
              </option>
            ))}
          </Select>
          <Select
            label="Emplacement"
            required
            value={form.locationId}
            onChange={(e) =>
              // Une dépense globale ne sort d'aucune caisse : paiement « Autre ».
              setForm({ ...form, locationId: e.target.value, method: e.target.value === GLOBAL_LOCATION ? "OTHER" : form.method })
            }
          >
            <option value="">Sélectionner…</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
                {l.isActive ? "" : " (désactivé)"}
              </option>
            ))}
            <option value={GLOBAL_LOCATION}>{GLOBAL_LOCATION_LABEL}</option>
          </Select>
          <AmountInput
            label={
              <span className="inline-flex items-center gap-1.5">
                Montant habituel
                <HelpTooltip text="Proposé chaque mois ; il reste modifiable au moment d'enregistrer (facture d'eau ou d'électricité variable…)." />
              </span>
            }
            required
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
          />
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Mode de paiement</span>
            <div className="flex gap-4 pt-1.5 text-sm text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="recurringMethod"
                  checked={form.method === "CASH"}
                  disabled={form.locationId === GLOBAL_LOCATION}
                  onChange={() => setForm({ ...form, method: "CASH" })}
                />
                <span className={form.locationId === GLOBAL_LOCATION ? "text-slate-400 dark:text-slate-500" : ""}>Espèces</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="recurringMethod" checked={form.method === "OTHER"} onChange={() => setForm({ ...form, method: "OTHER" })} />
                Autre (virement, Mvola…)
              </label>
            </div>
            {form.locationId === GLOBAL_LOCATION && (
              <p className="text-xs text-slate-500 dark:text-slate-400">Dépense globale : elle ne sort d'aucune caisse, elle se paie en « Autre ».</p>
            )}
          </div>
          <PayeeSelect value={form.payee} onChange={(payee) => setForm((f) => ({ ...f, payee }))} />
          <Input
            label={
              <span className="inline-flex items-center gap-1.5">
                Rappel à partir du
                <HelpTooltip text="Jour du mois (1 à 28) à partir duquel le rappel apparaît. Un mois non enregistré reste rappelé jusqu'à 2 mois plus tard." />
              </span>
            }
            type="number"
            min="1"
            max="28"
            required
            value={form.dayOfMonth}
            onChange={(e) => setForm({ ...form, dayOfMonth: e.target.value })}
          />
          <Input
            label="Premier mois concerné"
            type="month"
            required
            value={form.startMonth}
            onChange={(e) => setForm({ ...form, startMonth: e.target.value })}
          />
          <Input label="Note (optionnel)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          {editing && (
            <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2 dark:text-slate-300">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              Active (décochez pour suspendre les rappels sans supprimer le modèle)
            </label>
          )}
          {formError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2 dark:bg-red-500/10 dark:text-red-300">{formError}</p>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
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

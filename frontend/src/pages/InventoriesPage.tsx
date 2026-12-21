import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { Category, InventorySummary, Location } from "../lib/types";
import { buildCategoryTree } from "../lib/categoryTree";
import { formatAmount } from "../lib/format";
import { inventoryStatusLabel } from "../lib/inventory";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { PlusIcon } from "../components/ui/icons";
import { TableContainer } from "../components/ui/TableContainer";

const statusClass: Record<InventorySummary["status"], string> = {
  DRAFT: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
  VALIDATED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
  CANCELLED: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
};

const selectClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

// Liste des inventaires et ouverture d'un nouvel inventaire (Admin/Modérateur).
export function InventoriesPage() {
  const navigate = useNavigate();
  const [inventories, setInventories] = useState<InventorySummary[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ locationId: "", categoryId: "", note: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get<InventorySummary[]>("/inventories"),
      api.get<Location[]>("/locations"),
      api.get<Category[]>("/categories"),
    ])
      .then(([inv, l, c]) => {
        setInventories(inv);
        setLocations(l.filter((loc) => loc.isActive));
        setCategories(c);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"))
      .finally(() => setLoading(false));
  }, []);

  function openCreate() {
    setForm({ locationId: locations[0]?.id ?? "", categoryId: "", note: "" });
    setError(null);
    setCreating(true);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await api.post<{ id: string }>("/inventories", {
        locationId: form.locationId,
        categoryId: form.categoryId || null,
        note: form.note,
      });
      navigate(`/inventaires/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la création");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Inventaires</h1>
          <HelpTooltip text="Comptez le stock réel d'un emplacement, puis validez : le stock est corrigé pour chaque produit compté et les écarts sont enregistrés dans les mouvements de stock (type « Inventaire »)." />
        </div>
        <Button data-tour="add" onClick={openCreate}>
          <PlusIcon className="mr-1.5 h-4 w-4" />
          Nouvel inventaire
        </Button>
      </div>

      {error && !creating && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>
      )}

      <TableContainer>
        <table data-tour="table" className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Date</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Emplacement</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Produits</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">État</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Comptés</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Écarts</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  Valeur des écarts
                  <HelpTooltip text="Surplus moins manques, au prix d'achat au moment de la validation. Négatif = perte." />
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {inventories.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  Aucun inventaire. Cliquez sur « Nouvel inventaire » pour commencer un comptage.
                </td>
              </tr>
            )}
            {inventories.map((inv) => (
              <tr
                key={inv.id}
                onClick={() => navigate(`/inventaires/${inv.id}`)}
                className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                  {new Date(inv.createdAt).toLocaleDateString("fr-FR")}
                  <span className="block text-xs text-slate-400 dark:text-slate-500">par {inv.createdBy.name}</span>
                </td>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{inv.location.name}</td>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{inv.category?.name ?? "Tous"}</td>
                <td className="px-4 py-2">
                  <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${statusClass[inv.status]}`}>
                    {inventoryStatusLabel[inv.status]}
                  </span>
                </td>
                <td className="px-4 py-2 text-right text-slate-700 dark:text-slate-300">
                  {inv.countedCount}/{inv.lineCount}
                </td>
                <td className="px-4 py-2 text-right text-slate-700 dark:text-slate-300">
                  {inv.status === "VALIDATED" ? inv.differenceCount : "—"}
                </td>
                <td
                  className={`px-4 py-2 text-right ${
                    inv.status === "VALIDATED" && inv.differenceValue < 0 ? "text-red-600 dark:text-red-400" : "text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {inv.status === "VALIDATED" ? `${formatAmount(inv.differenceValue)} Ar` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableContainer>

      <Modal open={creating} onClose={() => setCreating(false)} title="Nouvel inventaire">
        <form onSubmit={handleCreate} className="space-y-4">
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Emplacement *
            <select required value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value })} className={selectClass}>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              Produits à compter
              <HelpTooltip text="Tous les produits, ou une seule catégorie (sous-catégories comprises) pour un inventaire partiel. Les produits désactivés qui ont encore du stock à cet emplacement sont inclus." />
            </span>
            <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={selectClass}>
              <option value="">Tous les produits</option>
              {buildCategoryTree(categories).map((c) => (
                <option key={c.id} value={c.id}>
                  {"— ".repeat(c.depth)}
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <Input label="Note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="ex. inventaire de fin d'année" />
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreating(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={saving || !form.locationId}>
              {saving ? "Création…" : "Commencer le comptage"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

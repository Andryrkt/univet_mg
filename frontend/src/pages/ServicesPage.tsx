import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../lib/api";
import type { Service } from "../lib/types";
import { formatAmount } from "../lib/format";
import { normalizeText } from "../lib/search";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { AmountInput } from "../components/ui/AmountInput";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { IconButton } from "../components/ui/IconButton";
import { SearchInput } from "../components/ui/SearchInput";
import { TableContainer } from "../components/ui/TableContainer";
import { BanIcon, PencilIcon, PlusIcon, RotateCcwIcon, TrashIcon } from "../components/ui/icons";

type Form = { name: string; category: string; unitLabel: string; price: string; description: string };
const EMPTY_FORM: Form = { name: "", category: "", unitLabel: "acte", price: "", description: "" };

// Unités proposées (texte libre : une autre unité reste possible).
const UNIT_SUGGESTIONS = ["acte", "jour", "nuit", "séance", "heure", "injection"];

const filterSelectClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

const DESCRIPTION =
  "Le catalogue des soins du cabinet : consultation, vaccination, chirurgie, hospitalisation, toilettage… Un soin se vend au point de vente dans la même vente que les produits, sans stock. Changer un prix vaut pour les ventes suivantes : les ventes passées gardent le leur. Un soin déjà vendu ne peut pas être supprimé : désactivez-le, il n'est plus proposé à la vente mais l'historique reste.";

export function ServicesPage() {
  const { user } = useAuth();
  const canWrite = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      setServices(await api.get<Service[]>("/services?stats=1"));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(services.map((s) => s.category).filter((c): c is string => !!c))).sort((a, b) => a.localeCompare(b, "fr")),
    [services],
  );
  const inactiveCount = services.filter((s) => !s.isActive).length;

  const rows = useMemo(() => {
    const q = normalizeText(search.trim());
    return services.filter(
      (s) =>
        (showInactive || s.isActive) &&
        (!category || s.category === category) &&
        (!q || normalizeText(s.name).includes(q) || normalizeText(s.category ?? "").includes(q)),
    );
  }, [services, search, category, showInactive]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, category });
    setError(null);
    setModalOpen(true);
  }

  function openEdit(s: Service) {
    setEditing(s);
    setForm({
      name: s.name,
      category: s.category ?? "",
      unitLabel: s.unitLabel,
      price: String(Number(s.price)),
      description: s.description ?? "",
    });
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body = { ...form, price: form.price === "" ? "" : Number(form.price) };
      if (editing) await api.patch(`/services/${editing.id}`, body);
      else await api.post("/services", body);
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(s: Service) {
    if (s.isActive && !confirm(`Désactiver « ${s.name} » ? Il ne sera plus proposé à la vente ; les ventes passées ne changent pas.`)) return;
    setError(null);
    try {
      await api.patch(`/services/${s.id}`, { isActive: !s.isActive });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur d'enregistrement");
    }
  }

  async function handleDelete(s: Service) {
    if (!confirm(`Supprimer définitivement « ${s.name} » ?`)) return;
    setError(null);
    try {
      await api.delete(`/services/${s.id}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur de suppression");
    }
  }

  const colSpan = canWrite ? 7 : 6;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Soins</h1>
          <HelpTooltip text={DESCRIPTION} />
        </div>
        {canWrite && (
          <Button data-tour="add" onClick={openCreate}>
            <PlusIcon className="mr-1.5 h-4 w-4" />
            Ajouter un soin
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} className="max-w-sm" />
        {categories.length > 0 && (
          <select data-tour="service-category" value={category} onChange={(e) => setCategory(e.target.value)} className={filterSelectClass} aria-label="Catégorie">
            <option value="">Toutes les catégories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
        {inactiveCount > 0 && (
          <label className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="rounded border-slate-300 dark:border-slate-700" />
            Afficher les désactivés ({inactiveCount})
          </label>
        )}
      </div>

      {error && !modalOpen && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}

      <TableContainer>
        <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Soin</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Catégorie</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Prix</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  Vendus
                  <HelpTooltip text="Quantité vendue et montant encaissable depuis la création du soin (ventes annulées exclues, retours déduits)." />
                </span>
              </th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Montant</th>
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
                  {search || category ? "Aucun résultat" : "Aucun soin dans le catalogue"}
                </td>
              </tr>
            ) : (
              rows.map((s) => {
                const used = (s.stats?.lineCount ?? 0) > 0;
                return (
                  <tr key={s.id} className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${s.isActive ? "" : "opacity-60"}`}>
                    <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{s.name}</span>
                      {s.description && <p className="max-w-md truncate text-xs text-slate-500 dark:text-slate-400" title={s.description}>{s.description}</p>}
                    </td>
                    <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{s.category ?? "—"}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {formatAmount(s.price)} Ar <span className="text-xs text-slate-400 dark:text-slate-500">/ {s.unitLabel}</span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{s.stats?.soldQuantity || "—"}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {s.stats?.revenue ? `${formatAmount(s.stats.revenue)} Ar` : "—"}
                    </td>
                    <td className="px-4 py-2">
                      {s.isActive ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Actif</span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-400">Désactivé</span>
                      )}
                    </td>
                    {canWrite && (
                      <td className="px-4 py-2">
                        <div data-tour="row-actions" className="flex items-center justify-end gap-0.5">
                          <IconButton label="Modifier" onClick={() => openEdit(s)}>
                            <PencilIcon />
                          </IconButton>
                          <IconButton label={s.isActive ? "Désactiver" : "Réactiver"} onClick={() => toggleActive(s)}>
                            {s.isActive ? <BanIcon /> : <RotateCcwIcon />}
                          </IconButton>
                          <IconButton
                            label={used ? "Soin déjà vendu : désactivez-le plutôt" : "Supprimer"}
                            variant="danger"
                            disabled={used}
                            onClick={() => handleDelete(s)}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Modifier « ${editing.name} »` : "Nouveau soin"}>
        <form onSubmit={handleSubmit} className="space-y-3">
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
          <Input label="Nom" required placeholder="Ex. : Consultation" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <Input
            label={
              <span className="inline-flex items-center gap-1.5">
                Catégorie (facultatif)
                <HelpTooltip text="Pour regrouper les soins : Consultation, Vaccination, Chirurgie, Hospitalisation, Toilettage… Choisissez une catégorie existante ou tapez-en une nouvelle." />
              </span>
            }
            list="service-categories"
            placeholder="Ex. : Vaccination"
            value={form.category}
            onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
          />
          <datalist id="service-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <AmountInput label="Prix (Ar)" required value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
            <Input
              label={
                <span className="inline-flex items-center gap-1.5">
                  Facturé par
                  <HelpTooltip text="L'unité du prix : « acte » pour une consultation ou un vaccin, « jour » ou « nuit » pour l'hospitalisation, « séance »… La quantité vendue se compte dans cette unité." />
                </span>
              }
              list="service-units"
              value={form.unitLabel}
              onChange={(e) => setForm((f) => ({ ...f, unitLabel: e.target.value }))}
            />
            <datalist id="service-units">
              {UNIT_SUGGESTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Description (facultatif)
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
          {editing && (editing.stats?.lineCount ?? 0) > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Un nouveau prix vaut pour les ventes suivantes ; les ventes déjà faites gardent leur prix.</p>
          )}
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

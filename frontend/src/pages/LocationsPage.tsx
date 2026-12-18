import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import type { Location } from "../lib/types";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { PlusIcon, PencilIcon, BanIcon, RotateCcwIcon } from "../components/ui/icons";
import { IconButton } from "../components/ui/IconButton";
import { SearchInput } from "../components/ui/SearchInput";
import { useClientPagination } from "../hooks/useClientPagination";
import { TableContainer } from "../components/ui/TableContainer";
import { Pagination } from "../components/ui/Pagination";

const emptyForm = { name: "", address: "", phone: "" };

export function LocationsPage() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Location | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  async function load() {
    try {
      setLocations(await api.get<Location[]>("/locations"));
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
    setModalOpen(true);
  }

  function openEdit(location: Location) {
    setEditing(location);
    setForm({ name: location.name, address: location.address ?? "", phone: location.phone ?? "" });
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = { name: form.name, address: form.address || null, phone: form.phone || null };
    try {
      if (editing) {
        await api.patch(`/locations/${editing.id}`, { ...payload, isActive: editing.isActive });
      } else {
        await api.post("/locations", payload);
      }
      setModalOpen(false);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(location: Location) {
    setError(null);
    try {
      await api.patch(`/locations/${location.id}`, {
        name: location.name,
        address: location.address,
        phone: location.phone,
        isActive: !location.isActive,
      });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur");
    }
  }

  const filteredLocations = search
    ? locations.filter((l) => {
        const q = search.toLowerCase();
        return l.name.toLowerCase().includes(q) || (l.address ?? "").toLowerCase().includes(q) || (l.phone ?? "").toLowerCase().includes(q);
      })
    : locations;

  const { page, setPage, total, totalPages, pageItems: pagedLocations } = useClientPagination(filteredLocations, search);

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Emplacements</h1>
          <HelpTooltip text="Vos points de vente/dépôts. Chacun a son propre stock, indépendant des autres — un produit peut être en stock à un emplacement et épuisé à un autre. N'importe quel utilisateur peut opérer depuis n'importe quel emplacement actif." />
        </div>
        <Button data-tour="add" onClick={openCreate}>
          <PlusIcon className="mr-1.5 h-4 w-4" />
          Ajouter
        </Button>
      </div>

      <SearchInput value={search} onChange={setSearch} className="max-w-sm" />

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <TableContainer scrollKey={page}>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Nom</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Adresse</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Téléphone</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  Statut
                  <HelpTooltip text="Désactiver un emplacement le retire des listes de sélection (vente, transfert, réception...) sans supprimer son historique ni son stock déjà enregistré." />
                </span>
              </th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredLocations.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  {search ? "Aucun résultat" : "Aucun emplacement. Cliquez sur « Ajouter » pour créer le premier."}
                </td>
              </tr>
            ) : (
              pagedLocations.map((l) => (
                <tr key={l.id} className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${!l.isActive ? "opacity-40" : ""}`}>
                  <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-200">{l.name}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{l.address ?? "—"}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{l.phone ?? "—"}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{l.isActive ? "Actif" : "Désactivé"}</td>
                  <td className="px-4 py-2">
                    <div data-tour="row-actions" className="flex items-center justify-end gap-0.5">
                      <IconButton label="Modifier" onClick={() => openEdit(l)}>
                        <PencilIcon />
                      </IconButton>
                      {l.isActive ? (
                        <IconButton label="Désactiver" variant="danger" onClick={() => toggleActive(l)}>
                          <BanIcon />
                        </IconButton>
                      ) : (
                        <IconButton label="Réactiver" onClick={() => toggleActive(l)}>
                          <RotateCcwIcon />
                        </IconButton>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>
      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Modifier l'emplacement" : "Nouvel emplacement"}>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input label="Nom" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input
            label="Adresse"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <Input label="Téléphone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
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

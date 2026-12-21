import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { isWalkInClient, walkInFirst } from "../lib/clients";
import { clientMatches, findClientWithPhone } from "../lib/search";
import { api, ApiError } from "../lib/api";
import type { Client } from "../lib/types";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { PlusIcon } from "../components/ui/icons";
import { SearchInput } from "../components/ui/SearchInput";
import { useClientPagination } from "../hooks/useClientPagination";
import { TableContainer } from "../components/ui/TableContainer";
import { Pagination } from "../components/ui/Pagination";

const emptyForm = { name: "", phone: "", email: "", address: "" };

export function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  async function load() {
    try {
      setClients(walkInFirst(await api.get<Client[]>("/clients")));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post("/clients", { ...form, email: form.email || null, address: form.address || null });
      setModalOpen(false);
      setForm(emptyForm);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  // Nom ou e-mail sans accents ni majuscules, téléphone quel que soit le format.
  const filteredClients = search ? clients.filter((c) => clientMatches(c, search)) : clients;
  const duplicateClient = modalOpen ? findClientWithPhone(clients.filter((c) => !isWalkInClient(c.id)), form.phone) : undefined;

  const { page, setPage, total, totalPages, pageItems: pagedClients } = useClientPagination(filteredClients, search);

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Clients</h1>
        <Button data-tour="add" onClick={() => setModalOpen(true)}>
          <PlusIcon className="mr-1.5 h-4 w-4" />
          Ajouter
        </Button>
      </div>

      <SearchInput value={search} onChange={setSearch} placeholder="Nom, téléphone ou e-mail…" className="max-w-sm" />

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <TableContainer scrollKey={page}>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Nom</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Téléphone</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Email</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Animaux</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredClients.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  {search ? "Aucun résultat" : "Aucun client"}
                </td>
              </tr>
            ) : (
              pagedClients.map((c) => (
                <tr key={c.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-2">
                    <Link to={`/clients/${c.id}`} className="font-medium text-slate-900 dark:text-slate-100 hover:underline">
                      {c.name}
                    </Link>
                    {Number(c.loyaltyPercent ?? 0) > 0 && (
                      <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                        Fidèle {Number(c.loyaltyPercent)} %
                      </span>
                    )}
                    {isWalkInClient(c.id) && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        ventes sans fiche
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{c.phone || "—"}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{c.email ?? "—"}</td>
                  <td className="px-4 py-2 text-right text-slate-700 dark:text-slate-300">{c.animals.length}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>
      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nouveau client">
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input label="Nom" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input
            label="Téléphone"
            required
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          {duplicateClient && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              Ce numéro est déjà celui de{" "}
              <Link to={`/clients/${duplicateClient.id}`} className="font-medium underline hover:no-underline">
                {duplicateClient.name}
              </Link>
              . Vérifiez qu'il ne s'agit pas du même client.
            </p>
          )}
          <Input
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            label="Adresse"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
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

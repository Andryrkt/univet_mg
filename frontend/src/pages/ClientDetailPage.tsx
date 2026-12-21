import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { ClientDetail } from "../lib/types";
import { formatAmount } from "../lib/format";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { PlusIcon } from "../components/ui/icons";
import { isWalkInClient } from "../lib/clients";
import { useAuth } from "../context/AuthContext";

const emptyForm = { name: "", species: "", breed: "", notes: "" };

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [client, setClient] = useState<ClientDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();
  const canManage = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [loyaltyInput, setLoyaltyInput] = useState("");
  const [loyaltyEditing, setLoyaltyEditing] = useState(false);
  const [loyaltySaving, setLoyaltySaving] = useState(false);

  async function load(showSpinner: boolean) {
    if (!id) return;
    if (showSpinner) setLoading(true);
    try {
      setClient(await api.get<ClientDetail>(`/clients/${id}`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      await api.post(`/clients/${id}/animals`, { ...form, breed: form.breed || null, notes: form.notes || null });
      setModalOpen(false);
      setForm(emptyForm);
      await load(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  // Client fidèle : remise en % accordée partout (null ou 0 = retirée).
  async function saveLoyalty(percent: number | null) {
    if (!id) return;
    setLoyaltySaving(true);
    setError(null);
    try {
      await api.patch(`/clients/${id}`, { loyaltyPercent: percent });
      setLoyaltyEditing(false);
      await load(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setLoyaltySaving(false);
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;
  if (!client) return <p className="text-red-600 dark:text-red-400">Client introuvable</p>;

  // Créance : reste dû sur les ventes non annulées pas entièrement payées.
  const unpaidSales = client.sales.filter((s) => !s.cancelledAt && Number(s.amountPaid) < Number(s.totalAmount));
  const due = unpaidSales.reduce((sum, s) => sum + Number(s.totalAmount) - Number(s.amountPaid), 0);
  const dueCount = unpaidSales.length;
  const loyaltyPercent = Number(client.loyaltyPercent ?? 0) || 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{client.name}</h1>
        {isWalkInClient(client.id) && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Client générique pour les ventes au comptoir sans fiche client, toujours payées intégralement. Seules les 50
            dernières ventes sont affichées ici ; l'historique complet est dans « Historique des ventes ».
          </p>
        )}
        {due > 0 && (
          <p className="mt-1 text-sm font-medium text-red-600 dark:text-red-400">
            Reste dû : {formatAmount(due)} Ar sur {dueCount} vente{dueCount > 1 ? "s" : ""}
          </p>
        )}
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {client.phone}
          {client.email ? ` · ${client.email}` : ""}
          {client.address ? ` · ${client.address}` : ""}
        </p>
      </div>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      {!isWalkInClient(client.id) && (loyaltyPercent > 0 || canManage) && (
        <div data-tour="client-loyalty" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-slate-100">Client fidèle</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {loyaltyPercent > 0
                  ? `${loyaltyPercent} % de remise sur ses achats, dans tous les emplacements (sauf si une promotion est plus avantageuse).`
                  : "Pas de remise fidélité."}
              </p>
            </div>
            {canManage && !loyaltyEditing && (
              <Button
                variant="secondary"
                onClick={() => {
                  setLoyaltyInput(loyaltyPercent > 0 ? String(loyaltyPercent) : "");
                  setLoyaltyEditing(true);
                }}
              >
                {loyaltyPercent > 0 ? "Modifier" : "Marquer comme fidèle"}
              </Button>
            )}
          </div>
          {canManage && loyaltyEditing && (
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                saveLoyalty(Number(loyaltyInput) || null);
              }}
            >
              <Input
                label="Remise fidélité (%)"
                type="number"
                min="0.5"
                max="100"
                step="0.5"
                required
                value={loyaltyInput}
                onChange={(e) => setLoyaltyInput(e.target.value)}
              />
              <Button type="submit" disabled={loyaltySaving}>
                {loyaltySaving ? "Enregistrement…" : "Enregistrer"}
              </Button>
              {loyaltyPercent > 0 && (
                <Button type="button" variant="secondary" disabled={loyaltySaving} onClick={() => saveLoyalty(null)}>
                  Retirer
                </Button>
              )}
              <Button type="button" variant="secondary" onClick={() => setLoyaltyEditing(false)}>
                Annuler
              </Button>
            </form>
          )}
        </div>
      )}

      <div data-tour="client-animals" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">Animaux</h2>
          {!isWalkInClient(client.id) && (
            <Button onClick={() => setModalOpen(true)}>
              <PlusIcon className="mr-1.5 h-4 w-4" />
              Ajouter un animal
            </Button>
          )}
        </div>
        {client.animals.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">Aucun animal enregistré.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {client.animals.map((a) => (
              <li key={a.id} className="py-2 text-sm">
                <Link to={`/animaux/${a.id}`} className="font-medium text-slate-800 underline-offset-2 hover:underline dark:text-slate-200">
                  {a.name}
                </Link>
                <span className="text-slate-500 dark:text-slate-400">
                  {" "}
                  — {a.species}
                  {a.breed ? ` (${a.breed})` : ""}
                </span>
                {(() => {
                  const count = client.sales.filter((s) => !s.cancelledAt && s.animal?.id === a.id).length;
                  return count > 0 ? (
                    <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                      · {count} achat{count > 1 ? "s" : ""}
                    </span>
                  ) : null;
                })()}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div data-tour="client-purchases" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h2 className="mb-3 font-semibold text-slate-900 dark:text-slate-100">Historique des achats</h2>
        {client.sales.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">Aucun achat enregistré.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {client.sales.map((s) => (
              <li key={s.id}>
                <Link
                  to={`/historique-ventes?sale=${s.id}`}
                  className="-mx-2 flex items-center justify-between gap-3 rounded px-2 py-2 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <span className="text-slate-700 dark:text-slate-300">
                    {new Date(s.createdAt).toLocaleString()}
                    {s.animal && <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">pour {s.animal.name}</span>}
                    {s.cancelledAt ? (
                      <span className="ml-2 text-xs text-slate-400 dark:text-slate-500">annulée</span>
                    ) : (
                      Number(s.amountPaid) < Number(s.totalAmount) && (
                        <span className="ml-2 text-xs font-medium text-red-600 dark:text-red-400">
                          reste {formatAmount(Number(s.totalAmount) - Number(s.amountPaid))} Ar
                        </span>
                      )
                    )}
                  </span>
                  <span
                    className={`font-medium ${
                      s.cancelledAt ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-900 dark:text-slate-100"
                    }`}
                  >
                    {formatAmount(s.totalAmount)} Ar
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nouvel animal">
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input label="Nom" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input
            label="Espèce"
            required
            value={form.species}
            onChange={(e) => setForm({ ...form, species: e.target.value })}
          />
          <Input label="Race" value={form.breed} onChange={(e) => setForm({ ...form, breed: e.target.value })} />
          <Input label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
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

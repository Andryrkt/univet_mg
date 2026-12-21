import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { AnimalDetail, CareRecord, Service } from "../lib/types";
import { formatAmount } from "../lib/format";
import { animalAge, careIsEmpty, careTitle, formatDecimal, toLocalInput, weightHistory } from "../lib/care-records";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Select } from "../components/ui/Select";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { IconButton } from "../components/ui/IconButton";
import { PencilIcon, PlusIcon, TrashIcon } from "../components/ui/icons";

type Form = {
  date: string;
  serviceId: string;
  title: string;
  performedById: string;
  weightKg: string;
  temperature: string;
  reason: string;
  diagnosis: string;
  treatment: string;
  notes: string;
};

const textareaClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function day(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

// Bloc d'observation d'une fiche (motif, diagnostic…), affiché s'il est rempli.
function Observation({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</dt>
      <dd className="whitespace-pre-line text-sm text-slate-700 dark:text-slate-300">{value}</dd>
    </div>
  );
}

// Fiche d'un animal : propriétaire, poids, historique de soins (soins vendus
// pour lui et fiches saisies à la main) et achats faits pour lui.
export function AnimalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const isManager = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [animal, setAnimal] = useState<AnimalDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [practitioners, setPractitioners] = useState<{ id: string; name: string }[]>([]);
  const [editing, setEditing] = useState<CareRecord | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    if (!id) return;
    try {
      setAnimal(await api.get<AnimalDetail>(`/animals/${id}`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    api
      .get<Service[]>("/services")
      .then(setServices)
      .catch(() => setServices([]));
    api
      .get<{ id: string; name: string }[]>("/care-records/practitioners")
      .then(setPractitioners)
      .catch(() => setPractitioners([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function openCreate() {
    setEditing(null);
    setForm({
      date: toLocalInput(new Date()),
      serviceId: "",
      title: "",
      performedById: user?.id ?? "",
      weightKg: "",
      temperature: "",
      reason: "",
      diagnosis: "",
      treatment: "",
      notes: "",
    });
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(r: CareRecord) {
    setEditing(r);
    setForm({
      date: toLocalInput(r.date),
      serviceId: r.serviceId ?? "",
      title: r.title ?? "",
      performedById: r.performedById ?? "",
      weightKg: r.weightKg ? formatDecimal(r.weightKg).replace(/\s/g, "") : "",
      temperature: r.temperature ? formatDecimal(r.temperature).replace(/\s/g, "") : "",
      reason: r.reason ?? "",
      diagnosis: r.diagnosis ?? "",
      treatment: r.treatment ?? "",
      notes: r.notes ?? "",
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form || !id) return;
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        ...form,
        date: form.date ? new Date(form.date).toISOString() : "",
        ...(editing?.saleItemId ? { serviceId: undefined } : {}),
      };
      if (editing) await api.patch(`/care-records/${editing.id}`, body);
      else await api.post(`/animals/${id}/care-records`, body);
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(r: CareRecord) {
    if (!confirm(`Supprimer la fiche « ${careTitle(r)} » du ${day(r.date)} ?`)) return;
    setError(null);
    try {
      await api.delete(`/care-records/${r.id}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur de suppression");
    }
  }

  if (loading) return <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>;
  if (!animal) return <p className="text-sm text-red-600 dark:text-red-400">{error ?? "Animal introuvable"}</p>;

  const age = animalAge(animal.birthDate);
  const weights = weightHistory(animal.careRecords);
  const lastWeight = weights[0];
  const previousWeight = weights[1];
  const toComplete = animal.careRecords.filter((r) => careIsEmpty(r) && !r.saleItem?.sale.cancelledAt).length;
  const activeServices = services.filter((s) => s.isActive || s.id === form?.serviceId);
  const fromSale = !!editing?.saleItemId;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to={`/clients/${animal.client.id}`} className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
            ← {animal.client.name}
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">{animal.name}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {animal.species}
            {animal.breed ? ` · ${animal.breed}` : ""}
            {age ? ` · ${age}` : ""}
            {" · "}propriétaire : {animal.client.name} ({animal.client.phone})
          </p>
          {animal.notes && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{animal.notes}</p>}
        </div>
        <Button data-tour="add" onClick={openCreate}>
          <PlusIcon className="mr-1.5 h-4 w-4" />
          Ajouter une fiche
        </Button>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}

      <div data-tour="animal-summary" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">Dernier poids</p>
          {lastWeight ? (
            <>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{formatDecimal(lastWeight.kg)} kg</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                le {day(lastWeight.date)}
                {previousWeight &&
                  ` · ${lastWeight.kg >= previousWeight.kg ? "+" : "−"}${formatDecimal(Math.abs(lastWeight.kg - previousWeight.kg))} kg depuis le ${day(previousWeight.date)}`}
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">Aucune pesée enregistrée</p>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">Soins</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{animal.careRecords.length}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {animal.careRecords[0] ? `dernier le ${day(animal.careRecords[0].date)}` : "aucun pour l'instant"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">Achats</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{animal.sales.filter((s) => !s.cancelledAt).length}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">ventes où il a été choisi</p>
        </div>
      </div>

      <section data-tour="animal-care" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            Historique de soins
            <HelpTooltip text="Un soin vendu au point de vente pour cet animal (animal choisi dans la vente) crée une fiche automatiquement : complétez-la avec le poids, la température, le motif, le diagnostic et le traitement. « Ajouter une fiche » enregistre aussi un contrôle, une pesée ou un soin fait sans vente." />
          </h2>
          {toComplete > 0 && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              {plural(toComplete, "fiche")} à compléter
            </span>
          )}
        </div>
        {animal.careRecords.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">
            Aucun soin enregistré. Choisissez l'animal dans la vente quand vous vendez un soin, ou cliquez sur « Ajouter une fiche ».
          </p>
        ) : (
          <ol className="space-y-3">
            {animal.careRecords.map((r) => {
              const cancelled = !!r.saleItem?.sale.cancelledAt;
              const empty = careIsEmpty(r);
              const canDelete = (isManager || r.createdById === user?.id) && (!r.saleItem || cancelled);
              return (
                <li key={r.id} className={`rounded-lg border p-3 ${cancelled ? "border-slate-200 opacity-70 dark:border-slate-800" : "border-slate-200 dark:border-slate-800"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {careTitle(r)}
                        {r.saleItem && r.saleItem.quantity > 1 && (
                          <span className="ml-1 text-sm font-normal text-slate-500 dark:text-slate-400">
                            × {r.saleItem.quantity} {r.saleItem.unitLabel}
                          </span>
                        )}
                        {r.service?.category && <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">{r.service.category}</span>}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {dateTime(r.date)}
                        {r.performedBy ? ` · par ${r.performedBy.name}` : ""}
                        {r.saleItem && (
                          <>
                            {" · "}
                            <Link to={`/historique-ventes?sale=${r.saleItem.sale.id}`} className="underline hover:text-slate-900 dark:hover:text-slate-100">
                              {cancelled ? "vente annulée" : "facturé"}
                            </Link>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {empty && !cancelled && (
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300"
                        >
                          À compléter
                        </button>
                      )}
                      <IconButton label="Modifier la fiche" onClick={() => openEdit(r)}>
                        <PencilIcon />
                      </IconButton>
                      {canDelete && (
                        <IconButton label="Supprimer la fiche" variant="danger" onClick={() => handleDelete(r)}>
                          <TrashIcon />
                        </IconButton>
                      )}
                    </div>
                  </div>
                  {(r.weightKg || r.temperature) && (
                    <p className="mt-2 flex flex-wrap gap-3 text-sm text-slate-700 dark:text-slate-300">
                      {r.weightKg && <span>Poids : <span className="font-medium">{formatDecimal(r.weightKg)} kg</span></span>}
                      {r.temperature && <span>Température : <span className="font-medium">{formatDecimal(r.temperature)} °C</span></span>}
                    </p>
                  )}
                  {!empty && (
                    <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Observation label="Motif" value={r.reason} />
                      <Observation label="Diagnostic" value={r.diagnosis} />
                      <Observation label="Traitement" value={r.treatment} />
                      <Observation label="Notes" value={r.notes} />
                    </dl>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section data-tour="animal-purchases" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 font-semibold text-slate-900 dark:text-slate-100">Achats pour {animal.name}</h2>
        {animal.sales.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">Aucune vente où cet animal a été choisi.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {animal.sales.map((s) => (
              <li key={s.id}>
                <Link
                  to={`/historique-ventes?sale=${s.id}`}
                  className="-mx-2 flex items-start justify-between gap-3 rounded px-2 py-2 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <span className="text-slate-700 dark:text-slate-300">
                    <span className="text-slate-500 dark:text-slate-400">{dateTime(s.createdAt)}</span>
                    {s.cancelledAt && <span className="ml-2 text-xs text-slate-400 dark:text-slate-500">annulée</span>}
                    <span className="block text-xs text-slate-600 dark:text-slate-400">
                      {s.items.map((i) => `${i.quantity} ${i.unitLabel} ${i.product?.name ?? i.service?.name ?? ""}`).join(", ")}
                    </span>
                  </span>
                  <span className={`whitespace-nowrap font-medium ${s.cancelledAt ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-900 dark:text-slate-100"}`}>
                    {formatAmount(s.totalAmount)} Ar
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={modalOpen && !!form}
        onClose={() => setModalOpen(false)}
        title={editing ? `${careTitle(editing)} — ${day(editing.date)}` : `Nouvelle fiche — ${animal.name}`}
        wide
      >
        {form && (
          <form onSubmit={handleSubmit} className="space-y-3">
            {formError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{formError}</p>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="Date et heure" type="datetime-local" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              <Select label="Réalisé par" value={form.performedById} onChange={(e) => setForm({ ...form, performedById: e.target.value })}>
                <option value="">Non précisé</option>
                {practitioners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              {fromSale ? (
                <p className="text-sm text-slate-600 dark:text-slate-400 sm:col-span-2">
                  Soin facturé : <span className="font-medium">{careTitle(editing as CareRecord)}</span> (le soin d'une fiche issue d'une vente ne se change pas).
                </p>
              ) : (
                <>
                  <Select label="Soin du catalogue (facultatif)" value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })}>
                    <option value="">Aucun (intitulé libre)</option>
                    {activeServices.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.category ? ` (${s.category})` : ""}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label={form.serviceId ? "Intitulé (facultatif)" : "Intitulé"}
                    required={!form.serviceId}
                    placeholder="Ex. : Contrôle, Pesée"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </>
              )}
              <Input label="Poids (kg)" inputMode="decimal" placeholder="Ex. : 12,5" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} />
              <Input
                label="Température (°C)"
                inputMode="decimal"
                placeholder="Ex. : 38,5"
                value={form.temperature}
                onChange={(e) => setForm({ ...form, temperature: e.target.value })}
              />
            </div>
            {(
              [
                ["reason", "Motif de la visite", 2],
                ["diagnosis", "Diagnostic", 2],
                ["treatment", "Traitement prescrit", 2],
                ["notes", "Notes", 2],
              ] as const
            ).map(([key, label, rows]) => (
              <label key={key} className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
                {label}
                <textarea rows={rows} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={textareaClass} />
              </label>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

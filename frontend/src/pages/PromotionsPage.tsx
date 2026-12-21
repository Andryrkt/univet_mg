import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import type { Location, Product, Promotion } from "../lib/types";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Select } from "../components/ui/Select";
import { Modal } from "../components/ui/Modal";
import { IconButton } from "../components/ui/IconButton";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { TableContainer } from "../components/ui/TableContainer";
import { PencilIcon, PlusIcon, TrashIcon, XIcon } from "../components/ui/icons";
import { formatAmount } from "../lib/format";

// Ligne du formulaire : produit, unité (vide = unité de stock, ou toutes les
// unités pour un %), type de remise et valeur.
type ItemForm = { productId: string; sellUnitId: string; kind: "percent" | "price"; value: string };
type PromotionForm = { name: string; startsAt: string; endsAt: string; locationId: string; isActive: boolean; items: ItemForm[] };

const emptyItem: ItemForm = { productId: "", sellUnitId: "", kind: "percent", value: "" };

function todayKey(): string {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 10);
}

function emptyForm(): PromotionForm {
  const today = todayKey();
  return { name: "", startsAt: today, endsAt: today, locationId: "", isActive: true, items: [{ ...emptyItem }] };
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function formatDay(iso: string): string {
  const [y, m, d] = dayKey(iso).split("-");
  return `${d}/${m}/${y}`;
}

// État d'une promotion aujourd'hui (jour local).
function promotionState(p: Promotion): { label: string; className: string } {
  const today = todayKey();
  if (!p.isActive) return { label: "Désactivée", className: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400" };
  if (dayKey(p.endsAt) < today) return { label: "Terminée", className: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400" };
  if (dayKey(p.startsAt) > today) return { label: "À venir", className: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" };
  return { label: "En cours", className: "bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300" };
}

function itemSummary(item: Promotion["items"][number]): string {
  const unit = item.sellUnit ? item.sellUnit.unit.symbol ?? item.sellUnit.unit.name : item.product.unit.symbol ?? item.product.unit.name;
  if (item.percent !== null) return `${item.product.name} −${Number(item.percent)} %${item.sellUnit ? ` (${unit})` : ""}`;
  return `${item.product.name} à ${formatAmount(item.price ?? 0)} Ar / ${unit}`;
}

export function PromotionsPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PromotionForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      setPromotions(await api.get<Promotion[]>("/promotions"));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    }
  }

  useEffect(() => {
    Promise.all([load(), api.get<Product[]>("/products"), api.get<Location[]>("/locations")])
      .then(([, p, l]) => {
        setProducts(p.filter((pr) => pr.isActive));
        setLocations(l.filter((loc) => loc.isActive));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"))
      .finally(() => setLoading(false));
  }, []);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(p: Promotion) {
    setEditingId(p.id);
    setForm({
      name: p.name,
      startsAt: dayKey(p.startsAt),
      endsAt: dayKey(p.endsAt),
      locationId: p.locationId ?? "",
      isActive: p.isActive,
      items: p.items.map((i) => ({
        productId: i.productId,
        sellUnitId: i.sellUnitId ?? "",
        kind: i.percent !== null ? "percent" : "price",
        value: String(Number(i.percent ?? i.price ?? 0)),
      })),
    });
    setFormError(null);
    setModalOpen(true);
  }

  function updateItem(index: number, patch: Partial<ItemForm>) {
    setForm((f) => ({ ...f, items: f.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const body = {
      name: form.name,
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      locationId: form.locationId || null,
      isActive: form.isActive,
      items: form.items.map((it) => ({
        productId: it.productId,
        sellUnitId: it.sellUnitId || null,
        percent: it.kind === "percent" ? Number(it.value) : null,
        price: it.kind === "price" ? Number(it.value) : null,
      })),
    };
    try {
      if (editingId) await api.patch(`/promotions/${editingId}`, body);
      else await api.post("/promotions", body);
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(p: Promotion) {
    if (!window.confirm(`Supprimer la promotion « ${p.name} » ? Les ventes déjà faites ne changent pas.`)) return;
    try {
      await api.delete(`/promotions/${p.id}`);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de la suppression");
    }
  }

  async function toggleActive(p: Promotion) {
    try {
      await api.patch(`/promotions/${p.id}`, {
        name: p.name,
        startsAt: dayKey(p.startsAt),
        endsAt: dayKey(p.endsAt),
        locationId: p.locationId,
        isActive: !p.isActive,
        items: p.items.map((i) => ({
          productId: i.productId,
          sellUnitId: i.sellUnitId,
          percent: i.percent !== null ? Number(i.percent) : null,
          price: i.price !== null ? Number(i.price) : null,
        })),
      });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Promotions</h1>
          <HelpTooltip text="Une promotion baisse le prix de certains produits pendant une période (dates incluses), dans un emplacement ou partout. Au point de vente, elle s'applique automatiquement ; si le client est fidèle ou si une remise manuelle est saisie, seule la remise la plus avantageuse est retenue." />
        </div>
        <Button onClick={openCreate} data-tour="promotions-new">
          <PlusIcon className="mr-1.5 h-4 w-4" />
          Nouvelle promotion
        </Button>
      </div>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <TableContainer>
        <table data-tour="table" className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Nom</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Période</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Emplacement</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Produits</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">État</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {promotions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  Aucune promotion
                </td>
              </tr>
            ) : (
              promotions.map((p) => {
                const state = promotionState(p);
                return (
                  <tr key={p.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">{p.name}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-700 dark:text-slate-300">
                      {formatDay(p.startsAt)} → {formatDay(p.endsAt)}
                    </td>
                    <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{p.location?.name ?? "Tous"}</td>
                    <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                      {p.items.map((i) => (
                        <span key={i.id} className="block">
                          {itemSummary(i)}
                        </span>
                      ))}
                    </td>
                    <td className="px-4 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${state.className}`}>{state.label}</span>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => toggleActive(p)}
                          className="mr-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                        >
                          {p.isActive ? "Désactiver" : "Activer"}
                        </button>
                        <IconButton label="Modifier" onClick={() => openEdit(p)}>
                          <PencilIcon />
                        </IconButton>
                        <IconButton label="Supprimer" variant="danger" onClick={() => handleDelete(p)}>
                          <TrashIcon />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableContainer>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? "Modifier la promotion" : "Nouvelle promotion"}>
        <form onSubmit={handleSubmit} className="space-y-3">
          {formError && (
            <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{formError}</p>
          )}
          <Input label="Nom" required placeholder="Promo de Noël…" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Du" type="date" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            <Input label="Au (inclus)" type="date" required value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
          </div>
          <Select label="Emplacement" value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value })}>
            <option value="">Tous les emplacements</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Produits</p>
            {form.items.map((item, index) => {
              const product = products.find((p) => p.id === item.productId);
              const unitPrice = item.sellUnitId
                ? Number(product?.sellUnits.find((su) => su.id === item.sellUnitId)?.sellingPrice ?? 0)
                : Number(product?.sellingPrice ?? 0);
              return (
                <div key={index} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-start gap-2">
                    <div className="flex-1">
                      <Select
                        label="Produit"
                        required
                        value={item.productId}
                        onChange={(e) => updateItem(index, { productId: e.target.value, sellUnitId: "" })}
                      >
                        <option value="">Sélectionner…</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    {form.items.length > 1 && (
                      <div className="pt-6">
                        <IconButton
                          label="Retirer ce produit"
                          variant="danger"
                          onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== index) }))}
                        >
                          <XIcon />
                        </IconButton>
                      </div>
                    )}
                  </div>
                  {product && (
                    <>
                      <div className="flex gap-4 text-sm text-slate-700 dark:text-slate-300">
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`kind-${index}`}
                            checked={item.kind === "percent"}
                            onChange={() => updateItem(index, { kind: "percent" })}
                          />
                          Remise en %
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`kind-${index}`}
                            checked={item.kind === "price"}
                            onChange={() => updateItem(index, { kind: "price" })}
                          />
                          Prix promo
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <Select label="Unité" value={item.sellUnitId} onChange={(e) => updateItem(index, { sellUnitId: e.target.value })}>
                          <option value="">
                            {item.kind === "percent" ? "Toutes les unités" : `${product.unit.symbol ?? product.unit.name} (unité de stock)`}
                          </option>
                          {product.sellUnits.map((su) => (
                            <option key={su.id} value={su.id}>
                              {su.unit.symbol ?? su.unit.name}
                            </option>
                          ))}
                        </Select>
                        <Input
                          label={item.kind === "percent" ? "Remise (%)" : "Prix promo (Ar)"}
                          type="number"
                          min="0"
                          max={item.kind === "percent" ? "100" : undefined}
                          step="any"
                          required
                          value={item.value}
                          onChange={(e) => updateItem(index, { value: e.target.value })}
                        />
                      </div>
                      {(item.kind === "price" || item.sellUnitId) && unitPrice > 0 && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">Prix normal : {formatAmount(unitPrice)} Ar</p>
                      )}
                    </>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setForm((f) => ({ ...f, items: [...f.items, { ...emptyItem }] }))}
              className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              + Ajouter un produit
            </button>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Active
          </label>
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

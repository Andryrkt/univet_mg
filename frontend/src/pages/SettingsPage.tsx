import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import { useSettings } from "../context/SettingsContext";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { HelpTooltip } from "../components/ui/HelpTooltip";

const emptyForm = { name: "", tagline: "", address: "", phone: "", email: "", expiryAlertDays: "90", slowMovingDays: "30", sellerMaxDiscountPercent: "10", expenseApprovalThreshold: "" };

export function SettingsPage() {
  const { settings, refresh } = useSettings();
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    setForm({
      name: settings.name,
      tagline: settings.tagline ?? "",
      address: settings.address ?? "",
      phone: settings.phone ?? "",
      email: settings.email ?? "",
      expiryAlertDays: String(settings.expiryAlertDays),
      slowMovingDays: String(settings.slowMovingDays),
      sellerMaxDiscountPercent: String(settings.sellerMaxDiscountPercent ?? 10),
      expenseApprovalThreshold: settings.expenseApprovalThreshold ? String(settings.expenseApprovalThreshold) : "",
    });
  }, [settings]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      await api.patch("/settings", {
        name: form.name,
        tagline: form.tagline || null,
        address: form.address || null,
        phone: form.phone || null,
        email: form.email || null,
        expiryAlertDays: Number(form.expiryAlertDays),
        slowMovingDays: Number(form.slowMovingDays),
        sellerMaxDiscountPercent: Number(form.sellerMaxDiscountPercent),
        expenseApprovalThreshold: form.expenseApprovalThreshold.trim() === "" ? null : Number(form.expenseApprovalThreshold),
      });
      await refresh();
      setSuccess(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Paramètres du cabinet</h1>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Ces informations apparaissent dans l'interface (barre latérale, page de connexion) et sur les documents
        imprimés (bons de commande et de réception).
      </p>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {success && <p className="rounded-lg bg-green-50 dark:bg-green-500/10 px-3 py-2 text-sm text-green-700 dark:text-green-300">Paramètres enregistrés.</p>}

      <form data-tour="settings-form" onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <Input label="Nom du cabinet" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input
          label="Sous-titre"
          value={form.tagline}
          onChange={(e) => setForm({ ...form, tagline: e.target.value })}
        />
        <Input
          label="Adresse"
          value={form.address}
          onChange={(e) => setForm({ ...form, address: e.target.value })}
        />
        <Input label="Téléphone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Input
          label="Email"
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <Input
          label={
            <span className="inline-flex items-center gap-1.5">
              Alerte péremption (jours avant échéance)
              <HelpTooltip text="Un lot est signalé dans « Produits qui périment bientôt » sur le tableau de bord dès qu'il reste ce nombre de jours ou moins avant sa date de péremption." />
            </span>
          }
          type="number"
          min="1"
          required
          value={form.expiryAlertDays}
          onChange={(e) => setForm({ ...form, expiryAlertDays: e.target.value })}
        />
        <Input
          label={
            <span className="inline-flex items-center gap-1.5">
              Produits peu vendus (jours sans vente pris en compte)
              <HelpTooltip text="Un produit actif est signalé dans « Produits peu vendus » sur le tableau de bord s'il n'a eu aucune vente depuis ce nombre de jours." />
            </span>
          }
          type="number"
          min="1"
          required
          value={form.slowMovingDays}
          onChange={(e) => setForm({ ...form, slowMovingDays: e.target.value })}
        />
        <Input
          label={
            <span className="inline-flex items-center gap-1.5">
              Remise maximale d'un vendeur (%)
              <HelpTooltip text="Remise manuelle la plus forte qu'un vendeur peut accorder, sur un produit comme sur l'ensemble de la vente. Les admins et modérateurs n'ont pas de limite. Les promotions et la remise fidélité ne sont pas concernées." />
            </span>
          }
          type="number"
          min="0"
          max="100"
          step="1"
          required
          value={form.sellerMaxDiscountPercent}
          onChange={(e) => setForm({ ...form, sellerMaxDiscountPercent: e.target.value })}
        />
        <Input
          label={
            <span className="inline-flex items-center gap-1.5">
              Validation des dépenses d'un vendeur au-delà de (Ar)
              <HelpTooltip text="Une dépense saisie par un vendeur au-dessus de ce montant reste « à valider » : elle ne compte pas (ni caisse, ni tableau de bord) tant qu'un Admin ou un Modérateur ne l'a pas validée. En espèces, l'argent ne sort de la caisse qu'à la validation. Laissez vide pour ne demander aucune validation." />
            </span>
          }
          type="number"
          min="0"
          step="1"
          placeholder="Aucune validation"
          value={form.expenseApprovalThreshold}
          onChange={(e) => setForm({ ...form, expenseApprovalThreshold: e.target.value })}
        />
        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={saving}>
            {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      </form>
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { PasswordInput } from "../ui/PasswordInput";

export const PASSWORD_MIN_LENGTH = 8;

const empty = { currentPassword: "", newPassword: "", confirm: "" };

// Changement de son propre mot de passe (lien « Mot de passe » de l'en-tête)
export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  function close() {
    setForm(empty);
    setError(null);
    setDone(null);
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.newPassword.length < PASSWORD_MIN_LENGTH) {
      setError(`Le nouveau mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`);
      return;
    }
    if (form.newPassword !== form.confirm) {
      setError("La confirmation ne correspond pas au nouveau mot de passe.");
      return;
    }
    setSaving(true);
    try {
      const result = await api.post<{ closedSessions: number }>("/users/me/password", {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      setForm(empty);
      setDone(
        result.closedSessions > 0
          ? `Mot de passe modifié. Vos ${result.closedSessions} autre(s) session(s) ouverte(s) ont été déconnectée(s).`
          : "Mot de passe modifié."
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de modifier le mot de passe");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={close} title="Changer mon mot de passe">
      {done ? (
        <div className="space-y-4">
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{done}</p>
          <div className="flex justify-end">
            <Button onClick={close}>Fermer</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <PasswordInput
            label="Mot de passe actuel"
            required
            autoComplete="current-password"
            value={form.currentPassword}
            onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
          />
          <PasswordInput
            label="Nouveau mot de passe"
            required
            autoComplete="new-password"
            value={form.newPassword}
            onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
          />
          <PasswordInput
            label="Confirmer le nouveau mot de passe"
            required
            autoComplete="new-password"
            value={form.confirm}
            onChange={(e) => setForm({ ...form, confirm: e.target.value })}
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Au moins {PASSWORD_MIN_LENGTH} caractères. Vos autres appareils connectés seront déconnectés.
          </p>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={close}>
              Annuler
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

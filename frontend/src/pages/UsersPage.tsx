import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import type { User } from "../lib/types";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { PasswordInput } from "../components/ui/PasswordInput";
import { Select } from "../components/ui/Select";
import { Modal } from "../components/ui/Modal";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { PlusIcon, BanIcon, RotateCcwIcon, KeyIcon } from "../components/ui/icons";
import { useAuth } from "../context/AuthContext";
import { PASSWORD_MIN_LENGTH } from "../components/account/ChangePasswordModal";
import { IconButton } from "../components/ui/IconButton";
import { SearchInput } from "../components/ui/SearchInput";
import { useClientPagination } from "../hooks/useClientPagination";
import { TableContainer } from "../components/ui/TableContainer";
import { Pagination } from "../components/ui/Pagination";

const emptyForm = { email: "", password: "", name: "", role: "SELLER" };

export function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const { user: currentUser } = useAuth();
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetForm, setResetForm] = useState({ newPassword: "", confirm: "" });
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSaving, setResetSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    try {
      setUsers(await api.get<User[]>("/users"));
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
      await api.post("/users", form);
      setModalOpen(false);
      setForm(emptyForm);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(user: User) {
    setError(null);
    try {
      await api.patch(`/users/${user.id}`, { isActive: !user.isActive, name: user.name, role: user.role });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur");
    }
  }

  function openReset(user: User) {
    setResetTarget(user);
    setResetForm({ newPassword: "", confirm: "" });
    setResetError(null);
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    if (resetForm.newPassword.length < PASSWORD_MIN_LENGTH) {
      setResetError(`Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`);
      return;
    }
    if (resetForm.newPassword !== resetForm.confirm) {
      setResetError("La confirmation ne correspond pas au mot de passe.");
      return;
    }
    setResetSaving(true);
    try {
      await api.post(`/users/${resetTarget.id}/password`, { newPassword: resetForm.newPassword });
      setNotice(`Mot de passe de ${resetTarget.name} réinitialisé. Communiquez-le-lui : il a été déconnecté de tous ses appareils.`);
      setResetTarget(null);
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : "Réinitialisation impossible");
    } finally {
      setResetSaving(false);
    }
  }

  const filteredUsers = search
    ? users.filter((u) => {
        const q = search.toLowerCase();
        return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.role.toLowerCase().includes(q);
      })
    : users;

  const { page, setPage, total, totalPages, pageItems: pagedUsers } = useClientPagination(filteredUsers, search);

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Utilisateurs</h1>
          <HelpTooltip text="Gérez les comptes de votre équipe et leurs rôles. Désactiver un compte l'empêche de se connecter, sans supprimer son historique (ventes, mouvements de stock…). N'importe quel utilisateur actif peut opérer depuis n'importe quel emplacement." />
        </div>
        <Button data-tour="add" onClick={() => setModalOpen(true)}>
          <PlusIcon className="mr-1.5 h-4 w-4" />
          Ajouter
        </Button>
      </div>

      <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par nom, email, rôle…" className="max-w-sm" />

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {notice && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{notice}</p>
      )}

      <TableContainer scrollKey={page}>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Nom</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Email</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  Rôle
                  <HelpTooltip text="Admin : accès complet. Modérateur : tout sauf les utilisateurs, les connexions et les paramètres. Vendeur : ventes, caisse, clients et dépenses, catalogue en lecture seule sans prix d'achat, pas d'annulation de vente. Détail par module : page Guide, « Rôles et permissions »." />
                </span>
              </th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  Statut
                  <HelpTooltip text="Un compte désactivé ne peut plus se connecter, mais son historique reste conservé." />
                </span>
              </th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredUsers.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  Aucun résultat
                </td>
              </tr>
            )}
            {pagedUsers.map((u) => (
              <tr key={u.id} className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${!u.isActive ? "opacity-40" : ""}`}>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{u.name}</td>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{u.email}</td>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{u.role}</td>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{u.isActive ? "Actif" : "Désactivé"}</td>
                <td className="px-4 py-2">
                  <div data-tour="row-actions" className="flex items-center justify-end gap-0.5">
                    {u.id !== currentUser?.id && (
                      <IconButton label="Réinitialiser le mot de passe" onClick={() => openReset(u)}>
                        <KeyIcon />
                      </IconButton>
                    )}
                    {u.isActive ? (
                      <IconButton label="Désactiver" variant="danger" onClick={() => toggleActive(u)}>
                        <BanIcon />
                      </IconButton>
                    ) : (
                      <IconButton label="Réactiver" onClick={() => toggleActive(u)}>
                        <RotateCcwIcon />
                      </IconButton>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableContainer>
      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />

      <Modal open={resetTarget !== null} onClose={() => setResetTarget(null)} title={`Réinitialiser le mot de passe — ${resetTarget?.name ?? ""}`}>
        <form onSubmit={handleReset} className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            À utiliser quand l'utilisateur a oublié son mot de passe. Il sera déconnecté de tous ses appareils ; communiquez-lui
            le nouveau mot de passe, il pourra ensuite le changer lui-même avec « Mot de passe » en haut de l'écran.
          </p>
          <PasswordInput
            label="Nouveau mot de passe"
            required
            autoComplete="new-password"
            value={resetForm.newPassword}
            onChange={(e) => setResetForm({ ...resetForm, newPassword: e.target.value })}
          />
          <PasswordInput
            label="Confirmer le mot de passe"
            required
            autoComplete="new-password"
            value={resetForm.confirm}
            onChange={(e) => setResetForm({ ...resetForm, confirm: e.target.value })}
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">Au moins {PASSWORD_MIN_LENGTH} caractères.</p>
          {resetError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{resetError}</p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setResetTarget(null)}>
              Annuler
            </Button>
            <Button type="submit" disabled={resetSaving}>
              {resetSaving ? "Enregistrement…" : "Réinitialiser"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nouvel utilisateur">
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input label="Nom" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input
            label="Email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <PasswordInput
            label={
              <span className="inline-flex items-center gap-1.5">
                Mot de passe
                <HelpTooltip text="Mot de passe initial du compte (au moins 8 caractères), à communiquer vous-même à l'utilisateur. Il pourra le changer avec « Mot de passe » en haut de l'écran." />
              </span>
            }
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <Select
            label={
              <span className="inline-flex items-center gap-1.5">
                Rôle
                <HelpTooltip text="Admin : accès complet. Modérateur : tout sauf les utilisateurs, les connexions et les paramètres. Vendeur : ventes, caisse, clients et dépenses, catalogue en lecture seule sans prix d'achat, pas d'annulation de vente. Détail par module : page Guide, « Rôles et permissions »." />
              </span>
            }
            required
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
          >
            <option value="ADMIN">Admin</option>
            <option value="MODERATOR">Modérateur</option>
            <option value="SELLER">Vendeur</option>
          </Select>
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

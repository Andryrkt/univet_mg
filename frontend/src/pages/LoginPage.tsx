import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { ApiError } from "../lib/api";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { PasswordInput } from "../components/ui/PasswordInput";
import { ThemeToggle } from "../components/ui/ThemeToggle";

export function LoginPage() {
  const { login, sessionEndReason, idleTimeoutMinutes } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await login(email, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Connexion impossible");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4 rounded-xl bg-white dark:bg-slate-900 p-8 shadow-lg">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{settings.name}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Connexion à l'espace de gestion</p>
        </div>

        {sessionEndReason && !error && (
          <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
            {sessionEndReason === "idle"
              ? `Vous avez été déconnecté après ${idleTimeoutMinutes} minutes sans activité. Veuillez vous reconnecter.`
              : "Votre session a été fermée. Veuillez vous reconnecter."}
          </p>
        )}
        {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

        <Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordInput
          label="Mot de passe"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Connexion…" : "Se connecter"}
        </Button>

        <div className="text-center">
          <button
            type="button"
            onClick={() => setForgotOpen((open) => !open)}
            aria-expanded={forgotOpen}
            aria-controls="forgot-password-help"
            className="text-sm text-slate-500 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-100"
          >
            Mot de passe oublié ?
          </button>
        </div>
        {forgotOpen && (
          <div
            id="forgot-password-help"
            className="space-y-1.5 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600 dark:bg-slate-800/60 dark:text-slate-300"
          >
            <p>
              Demandez à un <span className="font-medium">administrateur du cabinet</span> de réinitialiser votre mot de passe
              (page Utilisateurs). Il vous communiquera un mot de passe provisoire.
            </p>
            <p>Une fois connecté, changez-le avec « Mot de passe » en haut de l'écran.</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Vous êtes le seul administrateur ? La personne qui gère le serveur peut le réinitialiser (voir le README, section
              « Mot de passe oublié »).
            </p>
          </div>
        )}
      </form>
    </div>
  );
}

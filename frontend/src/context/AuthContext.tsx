import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, UNAUTHORIZED_EVENT } from "../lib/api";
import { getIdleMs, resetActivity } from "../lib/activity";
import type { User } from "../lib/types";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  // Pourquoi l'utilisateur a été déconnecté sans le demander : "idle" = inactivité,
  // "closed" = session fermée côté serveur (déconnexion forcée, compte désactivé…)
  sessionEndReason: SessionEndReason | null;
  // Délai de déconnexion automatique après inactivité
  idleTimeoutMinutes: number;
  login: (email: string, password: string) => Promise<void>;
  logout: (reason?: "idle") => Promise<void>;
  completeOnboarding: () => Promise<void>;
  markGuideSeen: (guideId: string) => Promise<void>;
  resetGuides: () => Promise<void>;
};

export type SessionEndReason = "idle" | "closed";
const DEFAULT_IDLE_TIMEOUT_MINUTES = 15;

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionEndReason, setSessionEndReason] = useState<SessionEndReason | null>(null);
  const [idleTimeoutMinutes, setIdleTimeoutMinutes] = useState(DEFAULT_IDLE_TIMEOUT_MINUTES);
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  useEffect(() => {
    function handleUnauthorized() {
      // Ignoré au démarrage (pas encore connecté) : seulement si on perd une session active
      if (!userRef.current) return;
      setSessionEndReason((current) => current ?? "closed");
      setUser(null);
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  useEffect(() => {
    api
      .get<User>("/auth/me")
      .then((me) => {
        if (me.idleTimeoutMinutes) setIdleTimeoutMinutes(me.idleTimeoutMinutes);
        setUser(me);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // Signal d'activité toutes les minutes tant que l'onglet est visible : permet
  // à la page Connexions de savoir qui a l'application ouverte.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const beat = () => {
      if (document.visibilityState === "visible") {
        // Le signal n'est pas une activité : il transmet depuis quand l'utilisateur n'a rien fait
        api.post("/auth/heartbeat", { idleSeconds: Math.floor(getIdleMs() / 1000) }).catch(() => {});
      }
    };
    const interval = window.setInterval(beat, 60_000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [userId]);

  async function login(email: string, password: string) {
    const loggedInUser = await api.post<User>("/auth/login", { email, password });
    resetActivity();
    if (loggedInUser.idleTimeoutMinutes) setIdleTimeoutMinutes(loggedInUser.idleTimeoutMinutes);
    setSessionEndReason(null);
    setUser(loggedInUser);
  }

  async function logout(reason?: "idle") {
    try {
      await api.post("/auth/logout", reason ? { reason } : undefined);
    } finally {
      // Déconnecté côté navigateur même si le serveur ne répond pas
      if (reason) setSessionEndReason(reason);
      setUser(null);
    }
  }

  async function completeOnboarding() {
    const updated = await api.patch<User>("/users/me", { completeOnboarding: true });
    setUser(updated);
  }

  async function markGuideSeen(guideId: string) {
    if (userRef.current?.seenGuides?.includes(guideId)) return;
    // Mise à jour immédiate pour ne pas relancer le guide en attendant la réponse
    setUser((prev) => (prev ? { ...prev, seenGuides: [...(prev.seenGuides ?? []), guideId] } : prev));
    const updated = await api.patch<User>("/users/me", { seenGuide: guideId });
    setUser(updated);
  }

  async function resetGuides() {
    const updated = await api.patch<User>("/users/me", { resetGuides: true });
    setUser(updated);
  }

  return (
    <AuthContext.Provider value={{ user, loading, sessionEndReason, idleTimeoutMinutes, login, logout, completeOnboarding, markGuideSeen, resetGuides }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans un AuthProvider");
  return ctx;
}

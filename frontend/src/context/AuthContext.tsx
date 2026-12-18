import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, UNAUTHORIZED_EVENT } from "../lib/api";
import type { User } from "../lib/types";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  // Vrai quand la session a été fermée côté serveur pendant l'utilisation (déconnexion forcée, compte désactivé…)
  sessionEnded: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  completeOnboarding: () => Promise<void>;
  markGuideSeen: (guideId: string) => Promise<void>;
  resetGuides: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionEnded, setSessionEnded] = useState(false);
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  useEffect(() => {
    function handleUnauthorized() {
      // Ignoré au démarrage (pas encore connecté) : seulement si on perd une session active
      if (!userRef.current) return;
      setSessionEnded(true);
      setUser(null);
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  useEffect(() => {
    api
      .get<User>("/auth/me")
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // Signal d'activité toutes les minutes tant que l'onglet est visible : permet
  // à la page Connexions de savoir qui a l'application ouverte.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const beat = () => {
      if (document.visibilityState === "visible") api.post("/auth/heartbeat").catch(() => {});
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
    setSessionEnded(false);
    setUser(loggedInUser);
  }

  async function logout() {
    await api.post("/auth/logout");
    setUser(null);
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
    <AuthContext.Provider value={{ user, loading, sessionEnded, login, logout, completeOnboarding, markGuideSeen, resetGuides }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans un AuthProvider");
  return ctx;
}

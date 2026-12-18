import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { matchPath, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { WELCOME_GUIDE_ID, canSeeGuide, getGuide, guides, type Guide } from "../lib/guides";

type TourContextValue = {
  // Guide en cours d'affichage (visite de bienvenue ou guide d'une page)
  activeGuide: Guide | null;
  active: boolean;
  // Guide de la page courante, s'il existe et que l'utilisateur y a accès
  pageGuide: Guide | null;
  start: (guideId?: string) => void;
  finish: () => void;
};

const TourContext = createContext<TourContextValue | null>(null);

function findPageGuide(pathname: string) {
  return guides.find((g) => g.path && matchPath({ path: g.path, end: true }, pathname)) ?? null;
}

export function TourProvider({ children }: { children: ReactNode }) {
  const { user, completeOnboarding, markGuideSeen } = useAuth();
  const { pathname } = useLocation();
  const [activeGuide, setActiveGuide] = useState<Guide | null>(null);

  const candidate = findPageGuide(pathname);
  const pageGuide = candidate && user && canSeeGuide(candidate, user.role) ? candidate : null;

  // Visite de bienvenue à la première connexion
  useEffect(() => {
    if (user && !user.onboardingCompletedAt) {
      setActiveGuide(getGuide(WELCOME_GUIDE_ID) ?? null);
    }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Un guide de page se ferme si l'utilisateur quitte la page
    let current = activeGuide;
    if (current?.path && !matchPath({ path: current.path, end: true }, pathname)) {
      setActiveGuide(null);
      current = null;
    }

    // Guide de la page à la première visite (une fois la visite de bienvenue terminée)
    if (current || !user?.onboardingCompletedAt || !pageGuide) return;
    if (user.seenGuides?.includes(pageGuide.id)) return;
    // Laisse la page s'afficher avant de lancer le guide
    const timer = window.setTimeout(() => setActiveGuide((current) => current ?? pageGuide), 400);
    return () => window.clearTimeout(timer);
  }, [pathname, user?.id, user?.onboardingCompletedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  function start(guideId?: string) {
    const guide = guideId ? getGuide(guideId) : pageGuide;
    if (guide) setActiveGuide(guide);
  }

  function finish() {
    const guide = activeGuide;
    setActiveGuide(null);
    if (!guide || !user) return;
    if (guide.id === WELCOME_GUIDE_ID) {
      if (!user.onboardingCompletedAt) completeOnboarding().catch(() => {});
    } else {
      // Terminé ou passé : il ne se relancera plus automatiquement
      markGuideSeen(guide.id).catch(() => {});
    }
  }

  return (
    <TourContext.Provider value={{ activeGuide, active: activeGuide !== null, pageGuide, start, finish }}>
      {children}
    </TourContext.Provider>
  );
}

export function useTour() {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTour doit être utilisé dans un TourProvider");
  return ctx;
}

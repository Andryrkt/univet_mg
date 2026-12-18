import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { getIdleMs, markActivity } from "../../lib/activity";
import { Button } from "../ui/Button";

// Avertissement affiché pendant la dernière minute avant la déconnexion
const WARNING_MS = 60 * 1000;
const CHECK_INTERVAL_MS = 1000;

// Actions qui comptent comme une activité. Le mouvement de souris et le défilement
// sont ignorés pendant l'avertissement : il faut cliquer ou taper pour rester connecté.
const ACTIVE_EVENTS = ["mousedown", "keydown", "touchstart"] as const;
const PASSIVE_EVENTS = ["mousemove", "wheel", "scroll"] as const;

// Déconnexion automatique après inactivité (monté dans la mise en page des pages connectées)
export function IdleLogout() {
  const { user, logout, idleTimeoutMinutes } = useAuth();
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  // Lu par les gestionnaires d'événements sans relancer l'effet
  const warningRef = useRef(false);
  const timeoutMs = idleTimeoutMinutes * 60 * 1000;

  useEffect(() => {
    if (!user) return;
    const onActive = () => markActivity();
    const onPassive = () => {
      if (!warningRef.current) markActivity();
    };
    for (const e of ACTIVE_EVENTS) window.addEventListener(e, onActive, { passive: true });
    for (const e of PASSIVE_EVENTS) window.addEventListener(e, onPassive, { passive: true, capture: true });

    let loggingOut = false;
    const interval = window.setInterval(() => {
      const idle = getIdleMs();
      if (idle >= timeoutMs) {
        if (!loggingOut) {
          loggingOut = true;
          logout("idle").catch(() => {});
        }
        return;
      }
      const remaining = timeoutMs - idle;
      warningRef.current = remaining <= WARNING_MS;
      setRemainingMs(remaining <= WARNING_MS ? remaining : null);
    }, CHECK_INTERVAL_MS);

    return () => {
      for (const e of ACTIVE_EVENTS) window.removeEventListener(e, onActive);
      for (const e of PASSIVE_EVENTS) window.removeEventListener(e, onPassive, { capture: true });
      window.clearInterval(interval);
    };
  }, [user?.id, timeoutMs]); // eslint-disable-line react-hooks/exhaustive-deps

  if (remainingMs === null) return null;

  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-900/60 p-4" role="alertdialog" aria-modal="true" aria-labelledby="idle-title">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-1">
          <h2 id="idle-title" className="font-semibold text-slate-900 dark:text-slate-100">
            Toujours là ?
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sans activité depuis {idleTimeoutMinutes - 1} minutes, vous allez être déconnecté dans{" "}
            <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{seconds} s</span>.
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => logout().catch(() => {})}>
            Se déconnecter
          </Button>
          <Button
            autoFocus
            onClick={() => {
              markActivity();
              warningRef.current = false;
              setRemainingMs(null);
            }}
          >
            Rester connecté
          </Button>
        </div>
      </div>
    </div>
  );
}

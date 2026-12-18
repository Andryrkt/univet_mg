import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useTour } from "../../context/TourContext";
import type { GuideStep } from "../../lib/guides";
import { Button } from "../ui/Button";
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "../ui/icons";

const SPOTLIGHT_PADDING = 6;
const GAP = 12;
const TOOLTIP_WIDTH = 320;
// Temps laissé à la page pour charger ses données avant de choisir les étapes affichables
const READY_TIMEOUT_MS = 2500;
const POLL_MS = 100;

function findTarget(step: GuideStep) {
  return step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;
}

export function TourOverlay() {
  const { user } = useAuth();
  const { activeGuide, finish } = useTour();
  const role = user?.role;
  const [steps, setSteps] = useState<GuideStep[] | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [tooltipHeight, setTooltipHeight] = useState(180);
  const tooltipRef = useRef<HTMLDivElement>(null);

  // Attend que la page soit prête, puis ne garde que les étapes dont l'élément est affiché
  // (un bouton réservé aux admins, un tableau vide, etc. sont simplement sautés).
  useEffect(() => {
    if (!activeGuide) return;
    setSteps(null);
    setStepIndex(0);
    const allowed = activeGuide.steps.filter((s) => !s.roles || (role && s.roles.includes(role)));
    const targeted = allowed.filter((s) => s.target);
    const startedAt = Date.now();

    const interval = window.setInterval(() => {
      const ready = targeted.length === 0 || targeted.some((s) => findTarget(s));
      if (ready || Date.now() - startedAt > READY_TIMEOUT_MS) {
        window.clearInterval(interval);
        setSteps(allowed.filter((s) => !s.target || findTarget(s)));
      }
    }, POLL_MS);
    return () => window.clearInterval(interval);
  }, [activeGuide, role]);

  const step = steps?.[stepIndex];

  useLayoutEffect(() => {
    if (!step) return;
    const el = findTarget(step);
    if (el) {
      const r = el.getBoundingClientRect();
      el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? "start" : "center" });
    }

    function updateRect() {
      const target = findTarget(step!);
      setRect(target ? target.getBoundingClientRect() : null);
    }
    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [step]);

  useLayoutEffect(() => {
    if (tooltipRef.current) setTooltipHeight(tooltipRef.current.offsetHeight);
  }, [step, rect]);

  const isLast = steps ? stepIndex === steps.length - 1 : false;

  function next() {
    if (isLast) finish();
    else setStepIndex((i) => i + 1);
  }

  function prev() {
    setStepIndex((i) => Math.max(0, i - 1));
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") prev();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Rien à montrer (toutes les étapes sautées) : on termine proprement
  useEffect(() => {
    if (steps && steps.length === 0) finish();
  }, [steps]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!activeGuide || !steps || !step) return null;

  // Élément visible dans la fenêtre (une partie peut être hors écran pour les grands tableaux)
  const visible = rect
    ? {
        top: Math.max(rect.top, 0),
        bottom: Math.min(rect.bottom, window.innerHeight),
        left: rect.left,
        width: rect.width,
      }
    : null;

  const spotlightStyle = visible
    ? {
        position: "fixed" as const,
        top: visible.top - SPOTLIGHT_PADDING,
        left: visible.left - SPOTLIGHT_PADDING,
        width: visible.width + SPOTLIGHT_PADDING * 2,
        height: visible.bottom - visible.top + SPOTLIGHT_PADDING * 2,
        boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.6)",
        borderRadius: "0.75rem",
        pointerEvents: "none" as const,
        transition: "all 150ms ease",
      }
    : {
        position: "fixed" as const,
        inset: 0,
        background: "rgba(15, 23, 42, 0.6)",
      };

  let tooltipTop: number;
  let tooltipLeft: number;
  if (visible) {
    const below = visible.bottom + SPOTLIGHT_PADDING + GAP;
    const above = visible.top - SPOTLIGHT_PADDING - GAP - tooltipHeight;
    if (below + tooltipHeight <= window.innerHeight - 8) tooltipTop = below;
    else if (above >= 8) tooltipTop = above;
    else tooltipTop = window.innerHeight - tooltipHeight - 16;
    tooltipLeft = Math.min(Math.max(visible.left, 16), window.innerWidth - TOOLTIP_WIDTH - 16);
  } else {
    tooltipTop = window.innerHeight / 2 - tooltipHeight / 2;
    tooltipLeft = window.innerWidth / 2 - TOOLTIP_WIDTH / 2;
  }

  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={activeGuide.title}>
      <div style={spotlightStyle} />
      <div
        ref={tooltipRef}
        className="fixed z-[101] rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900"
        style={{ top: tooltipTop, left: tooltipLeft, width: TOOLTIP_WIDTH }}
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Guide · {activeGuide.title}
            </p>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{step.title}</h3>
          </div>
          <button
            onClick={finish}
            className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
            aria-label="Fermer le guide"
            title="Fermer le guide (Échap)"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400">{step.text}</p>
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-1" aria-label={`Étape ${stepIndex + 1} sur ${steps.length}`}>
            {steps.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === stepIndex ? "w-4 bg-slate-900 dark:bg-slate-100" : "w-1.5 bg-slate-300 dark:bg-slate-700"
                }`}
              />
            ))}
          </div>
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <Button variant="secondary" onClick={prev} aria-label="Étape précédente">
                <ChevronLeftIcon className="h-4 w-4" />
              </Button>
            )}
            <Button onClick={next}>
              {isLast ? (
                "Terminer"
              ) : (
                <>
                  Suivant <ChevronRightIcon className="h-4 w-4" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

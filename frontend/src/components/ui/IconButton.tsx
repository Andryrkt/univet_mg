import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type IconButtonProps = {
  label: string;
  onClick: () => void;
  children: ReactNode;
  variant?: "default" | "danger";
  disabled?: boolean;
};

const variants = {
  default: "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100",
  danger: "text-red-500 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/10 dark:hover:text-red-300",
};

// Bouton icône avec libellé en infobulle (survol ou focus clavier). L'infobulle
// passe par un portail en position fixed pour ne pas être rognée par les
// tableaux en overflow-x-auto.
export function IconButton({ label, onClick, children, variant = "default", disabled }: IconButtonProps) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  function show(e: { currentTarget: HTMLElement }) {
    const rect = e.currentTarget.getBoundingClientRect();
    setPos({ top: rect.top - 6, left: rect.left + rect.width / 2 });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      onMouseEnter={show}
      onMouseLeave={() => setPos(null)}
      onFocus={show}
      onBlur={() => setPos(null)}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${variants[variant]}`}
    >
      {children}
      {pos &&
        createPortal(
          <span
            role="tooltip"
            className="pointer-events-none fixed z-[200] -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white shadow-lg dark:bg-slate-700"
            style={{ top: pos.top, left: pos.left }}
          >
            {label}
          </span>,
          document.body
        )}
    </button>
  );
}

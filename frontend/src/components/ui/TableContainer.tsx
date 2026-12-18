import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Hauteur minimale du tableau quand beaucoup de contenu le précède (formulaire…)
const MIN_HEIGHT = 280;
// Place gardée sous le tableau : pagination + espacement + marge basse de la page
const DEFAULT_RESERVE = 88;

type TableContainerProps = {
  children: ReactNode;
  // Change à chaque changement de page : le tableau revient en haut
  scrollKey?: unknown;
  reserve?: number;
  className?: string;
};

// Cadre de tableau qui tient dans la hauteur de l'écran : il défile à l'intérieur,
// l'en-tête des colonnes reste figé et la pagination placée dessous reste visible.
export function TableContainer({ children, scrollKey, reserve = DEFAULT_RESERVE, className = "" }: TableContainerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [maxHeight, setMaxHeight] = useState<number>();

  useLayoutEffect(() => {
    function update() {
      const el = ref.current;
      if (!el) return;
      // Position dans le document (indépendante du défilement de la page)
      const top = el.getBoundingClientRect().top + window.scrollY;
      const next = Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - top - reserve));
      setMaxHeight((prev) => (prev === next ? prev : next));
    }
    update();
    window.addEventListener("resize", update);
    // Le contenu au-dessus peut changer de taille (message d'erreur, chargement…)
    const observer = new ResizeObserver(update);
    if (ref.current?.parentElement) observer.observe(ref.current.parentElement);
    return () => {
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, [reserve]);

  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [scrollKey]);

  return (
    <div
      ref={ref}
      data-tour="table"
      style={{ maxHeight }}
      className={`overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 ${className}`}
    >
      {children}
    </div>
  );
}

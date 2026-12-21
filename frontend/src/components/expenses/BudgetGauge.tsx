import { formatAmount } from "../../lib/format";
import { BUDGET_WARNING_PERCENT, budgetStatusText, type BudgetLine } from "../../lib/expense-budgets";

// Couleurs d'état (réservées aux états) : toujours accompagnées d'un libellé.
const FILL = {
  ok: "bg-[#257de0] dark:bg-[#338ced]",
  warning: "bg-amber-500 dark:bg-amber-400",
  over: "bg-red-600 dark:bg-red-500",
} as const;

// Jauge d'un budget mensuel : part dépensée (plafonnée à la barre pleine),
// repère de l'alerte à 80 %, et état en toutes lettres.
export function BudgetGauge({ line, compact = false }: { line: BudgetLine; compact?: boolean }) {
  const ratio = line.budget > 0 ? line.spent / line.budget : 0;
  const width = Math.min(100, ratio * 100);
  return (
    <div
      className="space-y-1"
      title={`${line.name} : ${formatAmount(line.spent)} Ar dépensés sur ${formatAmount(line.budget)} Ar${
        line.pending > 0 ? `, ${formatAmount(line.pending)} Ar à valider` : ""
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium text-slate-800 dark:text-slate-200">{line.name}</span>
        <span className="tabular-nums text-slate-600 dark:text-slate-300">
          {formatAmount(line.spent)} / {formatAmount(line.budget)} Ar
        </span>
      </div>
      <div
        className="relative h-2.5 rounded-full bg-slate-100 dark:bg-slate-800"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={line.budget}
        aria-valuenow={line.spent}
        aria-label={`Budget ${line.name}`}
      >
        {width > 0 && <div className={`absolute inset-y-0 left-0 rounded-full ${FILL[line.status]}`} style={{ width: `${width}%` }} />}
        <div
          className="absolute -inset-y-0.5 w-0.5 bg-slate-400 dark:bg-slate-500"
          style={{ left: `${BUDGET_WARNING_PERCENT}%` }}
          aria-hidden="true"
        />
      </div>
      {!compact && (
        <p
          className={`text-xs ${
            line.status === "over"
              ? "font-medium text-red-700 dark:text-red-300"
              : line.status === "warning"
                ? "text-amber-800 dark:text-amber-200"
                : "text-slate-500 dark:text-slate-400"
          }`}
        >
          {budgetStatusText(line)}
          {line.pending > 0 && ` · ${formatAmount(line.pending)} Ar à valider en plus`}
        </p>
      )}
    </div>
  );
}

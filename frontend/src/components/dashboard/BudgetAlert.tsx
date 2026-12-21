import { Link } from "react-router-dom";
import { useBudgets } from "../../lib/expense-budgets";
import { BudgetGauge } from "../expenses/BudgetGauge";

// Tableau de bord : alerte quand un budget mensuel du mois en cours est
// dépassé ou atteint 80 % (tous emplacements). Rien si tout va bien.
export function BudgetAlert() {
  const budgets = useBudgets("");
  const alerts = (budgets ?? []).filter((b) => b.status !== "ok");
  if (alerts.length === 0) return null;
  const over = alerts.filter((b) => b.status === "over").length;

  return (
    <div
      data-tour="dashboard-budgets"
      className={`rounded-xl border p-4 ${
        over > 0
          ? "border-red-200 bg-red-50/60 dark:border-red-500/30 dark:bg-red-500/10"
          : "border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/10"
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">
          {over > 0
            ? `⚠ ${over} budget${over > 1 ? "s" : ""} dépassé${over > 1 ? "s" : ""} ce mois-ci`
            : `▲ ${alerts.length} budget${alerts.length > 1 ? "s" : ""} bientôt atteint${alerts.length > 1 ? "s" : ""}`}
        </h2>
        <Link to="/depenses/rapport" className="text-sm text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100">
          Voir les budgets →
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {alerts.map((b) => (
          <BudgetGauge key={b.categoryId} line={b} />
        ))}
      </div>
    </div>
  );
}

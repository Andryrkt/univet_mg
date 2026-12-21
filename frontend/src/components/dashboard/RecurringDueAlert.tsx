import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import type { DueRecurringExpense } from "../../lib/types";
import { formatAmount } from "../../lib/format";

// Tableau de bord : rappel des dépenses récurrentes à enregistrer (loyer,
// salaires…). Rien quand tout est à jour.
export function RecurringDueAlert() {
  const [due, setDue] = useState<DueRecurringExpense[]>([]);
  useEffect(() => {
    api
      .get<DueRecurringExpense[]>(`/recurring-expenses/due?tzOffset=${new Date().getTimezoneOffset()}`)
      .then(setDue)
      .catch(() => setDue([]));
  }, []);
  if (due.length === 0) return null;
  const total = due.reduce((s, d) => s + Number(d.amount), 0);
  const overdue = due.filter((d) => d.overdue).length;

  return (
    <div
      data-tour="dashboard-recurring"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100"
    >
      <span>
        {due.length} dépense{due.length > 1 ? "s" : ""} récurrente{due.length > 1 ? "s" : ""} à enregistrer (
        {due.slice(0, 3).map((d) => d.name).join(", ")}
        {due.length > 3 ? "…" : ""}) · environ {formatAmount(total)} Ar
        {overdue > 0 ? ` · ${overdue} en retard` : ""}
      </span>
      <Link
        to="/depenses"
        className="rounded-lg bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
      >
        Enregistrer
      </Link>
    </div>
  );
}

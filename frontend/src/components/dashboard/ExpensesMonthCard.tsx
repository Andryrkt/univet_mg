import { useState } from "react";
import { Link } from "react-router-dom";
import { formatAmount } from "../../lib/format";
import { monthLabel, shiftMonth, useExpenseReport } from "../../lib/expense-report";
import { CategoryBreakdown, ChangeText, ExpenseMonthlyChart } from "../expenses/ExpenseReportCharts";

// Carte du tableau de bord : dépenses des 6 derniers mois et principales
// catégories du mois choisi (mois courant par défaut), pour l'emplacement filtré.
export function ExpensesMonthCard({ locationId }: { locationId: string }) {
  const [month, setMonth] = useState("");
  const { report, error } = useExpenseReport({ months: 6, month, locationId });
  const selected = report?.month ?? "";

  return (
    <div data-tour="dashboard-expenses" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">Dépenses par mois</h2>
          {report && (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              <span className="capitalize">{monthLabel(selected)}</span> :{" "}
              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{formatAmount(report.total)} Ar</span>
              <span className="ml-2 font-medium text-slate-700 dark:text-slate-300">
                <ChangeText current={report.total} previous={report.previousTotal} against={monthLabel(shiftMonth(selected, -1), "month")} />
              </span>
            </p>
          )}
        </div>
        <Link to="/depenses/rapport" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
          Voir le rapport →
        </Link>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
      {!report && !error && <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>}

      {report && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            <ExpenseMonthlyChart months={report.months} selected={selected} onSelect={setMonth} />
          </div>
          <div className="min-w-0">
            <h3 className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">Principales catégories</h3>
            <CategoryBreakdown categories={report.categories} month={selected} total={report.total} limit={5} />
          </div>
        </div>
      )}
    </div>
  );
}

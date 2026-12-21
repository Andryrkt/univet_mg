import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import type { Location } from "../lib/types";
import { formatAmount } from "../lib/format";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { monthLabel, shiftMonth, useExpenseReport } from "../lib/expense-report";
import { CategoryBreakdown, ChangeText, ExpenseMonthlyChart } from "../components/expenses/ExpenseReportCharts";
import { BudgetGauge } from "../components/expenses/BudgetGauge";
import { useBudgets } from "../lib/expense-budgets";
import { useAuth } from "../context/AuthContext";

const MONTH_CHOICES = [6, 12] as const;

const filterSelectClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

// Rapport des dépenses : évolution mois par mois et répartition par catégorie
// du mois choisi, comparée au mois précédent.
export function ExpenseReportPage() {
  const [months, setMonths] = useState<(typeof MONTH_CHOICES)[number]>(6);
  const [month, setMonth] = useState("");
  const [locationId, setLocationId] = useState("");
  const [locations, setLocations] = useState<Location[]>([]);
  const { report, error } = useExpenseReport({ months, month, locationId });
  const { user } = useAuth();
  const isManager = user?.role === "ADMIN" || user?.role === "MODERATOR";
  // Budgets du mois affiché (tous emplacements : un budget n'est pas par site).
  const budgets = useBudgets(report?.month ?? "");

  useEffect(() => {
    api
      .get<Location[]>("/locations")
      .then(setLocations)
      .catch(() => setLocations([]));
  }, []);

  const selected = report?.month ?? "";
  const previousMonth = selected ? shiftMonth(selected, -1) : "";
  const windowTotal = report ? report.months.reduce((s, m) => s + m.amount, 0) : 0;
  const average = report && report.months.length > 0 ? windowTotal / report.months.length : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Rapport des dépenses</h1>
          <HelpTooltip text="Évolution des dépenses mois par mois et répartition par catégorie du mois choisi, comparée au mois précédent. Les dépenses annulées ne sont pas comptées. « Tous les emplacements » inclut les dépenses globales ; un emplacement choisi ne montre que ses propres dépenses." />
        </div>
        <Link to="/depenses" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
          ← Liste des dépenses
        </Link>
      </div>

      <div data-tour="expense-report-filters" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Emplacement
          <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className={filterSelectClass}>
            <option value="">Tous les emplacements</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
                {l.isActive ? "" : " (désactivé)"}
              </option>
            ))}
            <option value="global">Dépenses globales uniquement</option>
          </select>
        </label>
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="Période">
          {MONTH_CHOICES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMonths(m);
                setMonth("");
              }}
              aria-pressed={months === m}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                months === m
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {m} mois
            </button>
          ))}
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
      {!report && !error && <p className="text-slate-400 dark:text-slate-500">Chargement…</p>}

      {report && (
        <>
          <div data-tour="expense-report-summary" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs capitalize text-slate-500 dark:text-slate-400">{monthLabel(selected)}</p>
              <p className="text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatAmount(report.total)} Ar</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                <ChangeText current={report.total} previous={report.previousTotal} against={monthLabel(previousMonth, "month")} />
                {selected === report.currentMonth && " · mois en cours"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs capitalize text-slate-500 dark:text-slate-400">{monthLabel(previousMonth)}</p>
              <p className="text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatAmount(report.previousTotal)} Ar</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">mois précédent</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Moyenne mensuelle ({months} mois)</p>
              <p className="text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatAmount(average)} Ar</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">total {formatAmount(windowTotal)} Ar</p>
            </div>
          </div>

          <section
            data-tour="expense-report-months"
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="mb-2 font-semibold text-slate-900 dark:text-slate-100">Dépenses par mois</h2>
            <ExpenseMonthlyChart months={report.months} selected={selected} onSelect={setMonth} />
          </section>

          <section
            data-tour="expense-report-categories"
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="mb-3 font-semibold text-slate-900 dark:text-slate-100">
              Par catégorie — <span className="capitalize">{monthLabel(selected)}</span>
            </h2>
            <CategoryBreakdown categories={report.categories} month={selected} total={report.total} />
          </section>

          <section
            data-tour="expense-report-budgets"
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                Budgets — <span className="capitalize">{monthLabel(selected)}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tous emplacements{locationId ? " (le filtre d'emplacement ne s'applique pas aux budgets)" : ""} · repère gris : alerte à 80 %
              </p>
            </div>
            {budgets === null ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>
            ) : budgets.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aucun budget défini.
                {isManager ? (
                  <>
                    {" "}
                    Fixez un budget mensuel par catégorie dans{" "}
                    <Link to="/categories-depenses" className="underline hover:text-slate-900 dark:hover:text-slate-100">
                      Catégories de dépenses
                    </Link>
                    .
                  </>
                ) : (
                  " Un Admin ou un Modérateur peut en fixer dans « Catégories de dépenses »."
                )}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {budgets.map((b) => (
                  <BudgetGauge key={b.categoryId} line={b} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

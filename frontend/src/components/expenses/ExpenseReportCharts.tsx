import { useLayoutEffect, useRef, useState } from "react";
import { formatAmount } from "../../lib/format";
import { barPath, compactAmount, niceMax, percentChange } from "../../lib/chart";
import { monthLabel, shiftMonth, type ExpenseCategoryLine, type ExpenseMonth } from "../../lib/expense-report";

const HEIGHT = 200;
const MARGIN = { top: 22, right: 8, bottom: 26, left: 52 };
const BAR_MAX = 32;
const BAR_CLASS = "fill-[#257de0] dark:fill-[#338ced]";

const toggleClass =
  "rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100";

// Variation par rapport au mois précédent, en encre neutre (une hausse de
// dépenses n'est ni « bonne » ni « mauvaise » en soi).
export function ChangeText({ current, previous, against }: { current: number; previous: number; against?: string }) {
  const suffix = against ? ` par rapport à ${against}` : "";
  if (previous <= 0) {
    return <span>{current > 0 ? `nouveau${against ? ` (rien en ${against})` : ""}` : "—"}</span>;
  }
  const change = percentChange(current, previous) ?? 0;
  const rounded = Math.round(change);
  return (
    <span className="tabular-nums">
      {rounded === 0 ? "=" : change > 0 ? "▲" : "▼"} {change > 0 ? "+" : ""}
      {rounded.toLocaleString("fr-FR")} %{suffix}
    </span>
  );
}

// Dépenses mois par mois : une colonne par mois. Cliquer sur un mois le
// sélectionne pour la répartition par catégorie.
export function ExpenseMonthlyChart({
  months,
  selected,
  onSelect,
}: {
  months: ExpenseMonth[];
  selected: string;
  onSelect: (month: string) => void;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [width, setWidth] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    observer.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, [showTable]);

  const maxAmount = Math.max(0, ...months.map((m) => m.amount));
  const yMax = niceMax(maxAmount);
  const ticks = [0, 0.5, 1].map((t) => t * yMax);
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const slot = months.length > 0 ? plotWidth / months.length : 0;
  const barWidth = Math.max(4, Math.min(BAR_MAX, slot * 0.55));
  const y = (value: number) => MARGIN.top + plotHeight - (value / yMax) * plotHeight;
  const maxIndex = maxAmount > 0 ? months.findIndex((m) => m.amount === maxAmount) : -1;
  const labelEvery = slot >= 34 ? 1 : 2;
  const hoveredMonth = hovered !== null ? months[hovered] : null;
  const tooltipLeft =
    hovered !== null ? Math.min(Math.max(MARGIN.left + slot * hovered + slot / 2, 100), Math.max(width - 100, 100)) : 0;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">Cliquez sur un mois pour voir sa répartition par catégorie.</p>
        <button type="button" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable} className={toggleClass}>
          {showTable ? "Graphique" : "Tableau"}
        </button>
      </div>

      {showTable ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="min-w-full text-sm">
            <thead className="sticky top-0 bg-white dark:bg-slate-900">
              <tr className="text-left text-slate-500 dark:text-slate-400">
                <th className="py-1 font-medium">Mois</th>
                <th className="py-1 text-right font-medium">Dépenses</th>
                <th className="py-1 text-right font-medium">Espèces</th>
                <th className="py-1 text-right font-medium">Autre</th>
                <th className="py-1 text-right font-medium">Total</th>
                <th className="py-1 text-right font-medium">Mois précédent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
              {months.map((m) => (
                <tr
                  key={m.month}
                  onClick={() => onSelect(m.month)}
                  className={`cursor-pointer text-slate-700 dark:text-slate-300 ${
                    m.month === selected ? "bg-slate-100 font-medium dark:bg-slate-800" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <td className="py-1 capitalize">{monthLabel(m.month)}</td>
                  <td className="py-1 text-right">{m.count}</td>
                  <td className="py-1 text-right">{formatAmount(m.cash)} Ar</td>
                  <td className="py-1 text-right">{formatAmount(m.other)} Ar</td>
                  <td className="py-1 text-right">{formatAmount(m.amount)} Ar</td>
                  <td className="py-1 text-right text-slate-500 dark:text-slate-400">
                    <ChangeText current={m.amount} previous={m.previousAmount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={containerRef} className="relative" onMouseLeave={() => setHovered(null)}>
          {width > 0 && (
            <svg width={width} height={HEIGHT} role="img" aria-label="Dépenses par mois">
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={MARGIN.left}
                    x2={width - MARGIN.right}
                    y1={y(t)}
                    y2={y(t)}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth={1}
                  />
                  <text x={MARGIN.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-slate-400 text-[11px] dark:fill-slate-500">
                    {compactAmount(t)}
                  </text>
                </g>
              ))}

              {months.map((m, i) => {
                const cx = MARGIN.left + slot * i + slot / 2;
                const barHeight = (m.amount / yMax) * plotHeight;
                const isSelected = m.month === selected;
                return (
                  <g key={m.month}>
                    {(isSelected || hovered === i) && (
                      <rect
                        x={MARGIN.left + slot * i}
                        y={MARGIN.top}
                        width={slot}
                        height={plotHeight}
                        className={isSelected ? "fill-slate-100 dark:fill-slate-800" : "fill-slate-50 dark:fill-slate-800/50"}
                      />
                    )}
                    {barHeight > 0 && <path d={barPath(cx - barWidth / 2, y(m.amount), barWidth, barHeight)} className={BAR_CLASS} />}
                    {(i === maxIndex || (isSelected && m.amount > 0)) && (
                      <text
                        x={cx}
                        y={y(m.amount) - 6}
                        textAnchor="middle"
                        className="fill-slate-700 text-[11px] font-medium dark:fill-slate-300"
                      >
                        {compactAmount(m.amount)}
                      </text>
                    )}
                    {(i % labelEvery === (months.length - 1) % labelEvery || isSelected) && (
                      <text
                        x={cx}
                        y={HEIGHT - 8}
                        textAnchor="middle"
                        className={`text-[11px] ${
                          isSelected ? "fill-slate-900 font-semibold dark:fill-slate-100" : "fill-slate-400 dark:fill-slate-500"
                        }`}
                      >
                        {monthLabel(m.month, "short")}
                      </text>
                    )}
                    {/* Zone de clic et de survol : toute la colonne, plus large que la barre. */}
                    <rect
                      x={MARGIN.left + slot * i}
                      y={MARGIN.top}
                      width={slot}
                      height={plotHeight + MARGIN.bottom}
                      fill="transparent"
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      aria-label={`${monthLabel(m.month)} : ${formatAmount(m.amount)} Ar`}
                      onMouseEnter={() => setHovered(i)}
                      onFocus={() => setHovered(i)}
                      onBlur={() => setHovered(null)}
                      onClick={() => onSelect(m.month)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelect(m.month);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    />
                  </g>
                );
              })}

              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(0)}
                y2={y(0)}
                className="stroke-slate-300 dark:stroke-slate-700"
                strokeWidth={1}
              />
            </svg>
          )}

          {hoveredMonth && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-950"
              style={{ left: tooltipLeft, top: 0 }}
            >
              <p className="font-medium capitalize text-slate-900 dark:text-slate-100">{monthLabel(hoveredMonth.month)}</p>
              <p className="text-slate-600 dark:text-slate-300">
                Total : <span className="font-medium tabular-nums">{formatAmount(hoveredMonth.amount)} Ar</span>
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                Espèces {formatAmount(hoveredMonth.cash)} Ar · Autre {formatAmount(hoveredMonth.other)} Ar
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {hoveredMonth.count} dépense{hoveredMonth.count > 1 ? "s" : ""} ·{" "}
                <ChangeText
                  current={hoveredMonth.amount}
                  previous={hoveredMonth.previousAmount}
                  against={monthLabel(shiftMonth(hoveredMonth.month, -1), "month")}
                />
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Répartition par catégorie d'un mois : barre du mois, repère gris du mois
// précédent, montant, part du mois et variation. `limit` : n'affiche que les
// plus grosses catégories (le reste est résumé en une ligne).
export function CategoryBreakdown({
  categories,
  month,
  total,
  limit,
}: {
  categories: ExpenseCategoryLine[];
  month: string;
  total: number;
  limit?: number;
}) {
  const [showTable, setShowTable] = useState(false);
  const previousMonth = monthLabel(shiftMonth(month, -1), "month");
  const shown = limit ? categories.filter((c) => c.amount > 0).slice(0, limit) : categories;
  const rest = limit ? categories.filter((c) => c.amount > 0).slice(limit) : [];
  const restAmount = rest.reduce((s, c) => s + c.amount, 0);
  const scale = Math.max(0, ...shown.map((c) => Math.max(c.amount, c.previous))) || 1;
  const share = (amount: number) => (total > 0 ? Math.round((amount / total) * 100) : 0);

  if (categories.length === 0) {
    return <p className="text-sm text-slate-400 dark:text-slate-500">Aucune dépense en {monthLabel(month)} ni le mois précédent.</p>;
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#257de0] dark:bg-[#338ced]" />
            <span className="capitalize">{monthLabel(month, "month")}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 bg-slate-500 dark:bg-slate-400" />
            <span className="capitalize">{previousMonth}</span>
          </span>
        </div>
        {!limit && (
          <button type="button" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable} className={toggleClass}>
            {showTable ? "Graphique" : "Tableau"}
          </button>
        )}
      </div>

      {showTable ? (
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left text-slate-500 dark:text-slate-400">
              <th className="py-1 font-medium">Catégorie</th>
              <th className="py-1 text-right font-medium capitalize">{monthLabel(month, "month")}</th>
              <th className="py-1 text-right font-medium">Part</th>
              <th className="py-1 text-right font-medium capitalize">{previousMonth}</th>
              <th className="py-1 text-right font-medium">Écart</th>
              <th className="py-1 text-right font-medium">Variation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
            {categories.map((c) => (
              <tr key={c.categoryId} className="text-slate-700 dark:text-slate-300">
                <td className="py-1">{c.name}</td>
                <td className="py-1 text-right">{formatAmount(c.amount)} Ar</td>
                <td className="py-1 text-right">{share(c.amount)} %</td>
                <td className="py-1 text-right">{formatAmount(c.previous)} Ar</td>
                <td className="py-1 text-right">
                  {c.amount - c.previous > 0 ? "+" : ""}
                  {formatAmount(c.amount - c.previous)} Ar
                </td>
                <td className="py-1 text-right text-slate-500 dark:text-slate-400">
                  <ChangeText current={c.amount} previous={c.previous} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="space-y-2.5">
          {shown.map((c) => (
            <li
              key={c.categoryId}
              className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm"
              title={`${c.name} : ${formatAmount(c.amount)} Ar en ${monthLabel(month, "month")} (${c.count} dépense${c.count > 1 ? "s" : ""}), ${formatAmount(c.previous)} Ar en ${previousMonth}`}
            >
              <span className="truncate text-slate-700 dark:text-slate-300">{c.name}</span>
              <span className="relative h-4">
                <span className="absolute inset-y-1 left-0 right-0 rounded bg-slate-100 dark:bg-slate-800" />
                {c.amount > 0 && (
                  <span
                    className="absolute inset-y-1 left-0 rounded-r bg-[#257de0] dark:bg-[#338ced]"
                    style={{ width: `${(c.amount / scale) * 100}%` }}
                  />
                )}
                {c.previous > 0 && (
                  <span
                    className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-slate-500 ring-2 ring-white dark:bg-slate-400 dark:ring-slate-900"
                    style={{ left: `${(c.previous / scale) * 100}%` }}
                  />
                )}
              </span>
              <span className="whitespace-nowrap text-right tabular-nums text-slate-900 dark:text-slate-100">
                {formatAmount(c.amount)} Ar
                <span className="ml-2 inline-block w-20 text-xs text-slate-500 dark:text-slate-400">
                  <ChangeText current={c.amount} previous={c.previous} />
                </span>
              </span>
            </li>
          ))}
          {rest.length > 0 && (
            <li className="text-xs text-slate-500 dark:text-slate-400">
              + {rest.length} autre{rest.length > 1 ? "s" : ""} catégorie{rest.length > 1 ? "s" : ""} : {formatAmount(restAmount)} Ar
            </li>
          )}
          {shown.length === 0 && (
            <li className="text-sm text-slate-400 dark:text-slate-500">Aucune dépense en {monthLabel(month)}.</li>
          )}
        </ul>
      )}
    </div>
  );
}

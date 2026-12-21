import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { formatAmount } from "../../lib/format";

type TrendPoint = { date: string; revenue: number; salesCount: number };
type TrendData = {
  days: number;
  series: TrendPoint[];
  total: { revenue: number; salesCount: number };
  previous: { revenue: number; salesCount: number };
};

const PERIODS = [7, 30] as const;
const HEIGHT = 220;
const MARGIN = { top: 24, right: 8, bottom: 28, left: 56 };
const BAR_MAX = 24;
const RADIUS = 4;

// « AAAA-MM-JJ » → Date locale à midi (évite tout décalage de fuseau à l'affichage).
function toDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

// Graduation « ronde » : 1, 2 ou 5 × 10^n, au-dessus du maximum.
function niceMax(value: number): number {
  if (value <= 0) return 1000;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * magnitude >= value) ?? 10;
  return step * magnitude;
}

function compactAmount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;
  if (value >= 1_000) return `${(value / 1_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k`;
  return value.toLocaleString("fr-FR");
}

// Colonne arrondie en haut (4px), carrée sur la ligne de base.
function barPath(x: number, y: number, width: number, height: number): string {
  const r = Math.min(RADIUS, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

export function SalesTrendChart({ locationId }: { locationId: string }) {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7);
  const [data, setData] = useState<TrendData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const params = new URLSearchParams({ days: String(days), tzOffset: String(new Date().getTimezoneOffset()) });
    if (locationId) params.set("locationId", locationId);
    api
      .get<TrendData>(`/dashboard/sales-trend?${params.toString()}`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erreur de chargement");
      });
    return () => {
      cancelled = true;
    };
  }, [days, locationId]);

  const hasData = data !== null;
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    observer.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => observer.disconnect();
    // Le conteneur n'existe qu'une fois les données chargées, en vue graphique.
  }, [showTable, hasData]);

  const series = data?.series ?? [];
  const maxRevenue = Math.max(0, ...series.map((d) => d.revenue));
  const yMax = niceMax(maxRevenue);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * yMax);
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const slot = series.length > 0 ? plotWidth / series.length : 0;
  const barWidth = Math.max(2, Math.min(BAR_MAX, slot * 0.6));
  const y = (value: number) => MARGIN.top + plotHeight - (value / yMax) * plotHeight;
  const maxIndex = maxRevenue > 0 ? series.findIndex((d) => d.revenue === maxRevenue) : -1;
  const labelEvery = series.length > 10 ? 5 : 1;

  const change =
    data && data.previous.revenue > 0 ? ((data.total.revenue - data.previous.revenue) / data.previous.revenue) * 100 : null;

  const hoveredPoint = hovered !== null ? series[hovered] : null;
  const tooltipLeft =
    hovered !== null ? Math.min(Math.max(MARGIN.left + slot * hovered + slot / 2, 90), Math.max(width - 90, 90)) : 0;

  return (
    <div data-tour="dashboard-trend" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">Ventes des {days} derniers jours</h2>
          {data && (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{formatAmount(data.total.revenue)} Ar</span>{" "}
              · {data.total.salesCount} vente{data.total.salesCount > 1 ? "s" : ""}
              {change !== null ? (
                <span className="ml-2 font-medium text-slate-700 dark:text-slate-300">
                  {change >= 0 ? "▲" : "▼"} {change >= 0 ? "+" : ""}
                  {change.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} % par rapport aux {days} jours précédents
                </span>
              ) : (
                <span className="ml-2">· aucune vente sur les {days} jours précédents</span>
              )}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="Période">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setDays(p);
                  setHovered(null);
                }}
                aria-pressed={days === p}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  days === p
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                {p} jours
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            aria-pressed={showTable}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {showTable ? "Graphique" : "Tableau"}
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      {!data && !error && <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>}

      {data && showTable && (
        <div className="max-h-72 overflow-y-auto">
          <table className="min-w-full text-sm">
            <thead className="sticky top-0 bg-white dark:bg-slate-900">
              <tr className="text-left text-slate-500 dark:text-slate-400">
                <th className="py-1 font-medium">Date</th>
                <th className="py-1 text-right font-medium">Ventes</th>
                <th className="py-1 text-right font-medium">Chiffre d'affaires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {series.map((d) => (
                <tr key={d.date} className="text-slate-700 dark:text-slate-300">
                  <td className="py-1">{toDate(d.date).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}</td>
                  <td className="py-1 text-right">{d.salesCount}</td>
                  <td className="py-1 text-right">{formatAmount(d.revenue)} Ar</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && !showTable && (
        <div ref={containerRef} className="relative" onMouseLeave={() => setHovered(null)}>
          {width > 0 && (
            <svg
              width={width}
              height={HEIGHT}
              role="img"
              aria-label={`Chiffre d'affaires par jour sur les ${days} derniers jours, total ${formatAmount(data.total.revenue)} Ar`}
            >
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
                  <text
                    x={MARGIN.left - 8}
                    y={y(t)}
                    dy="0.32em"
                    textAnchor="end"
                    className="fill-slate-400 text-[11px] dark:fill-slate-500"
                  >
                    {compactAmount(t)}
                  </text>
                </g>
              ))}

              {series.map((d, i) => {
                const cx = MARGIN.left + slot * i + slot / 2;
                const barHeight = (d.revenue / yMax) * plotHeight;
                const label = toDate(d.date).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
                return (
                  <g key={d.date}>
                    {hovered === i && (
                      <rect
                        x={MARGIN.left + slot * i}
                        y={MARGIN.top}
                        width={slot}
                        height={plotHeight}
                        className="fill-slate-100 dark:fill-slate-800/60"
                      />
                    )}
                    {barHeight > 0 && (
                      <path
                        d={barPath(cx - barWidth / 2, y(d.revenue), barWidth, barHeight)}
                        className="fill-[#257de0] dark:fill-[#338ced]"
                      />
                    )}
                    {i === maxIndex && (
                      <text
                        x={cx}
                        y={y(d.revenue) - 6}
                        textAnchor="middle"
                        className="fill-slate-700 text-[11px] font-medium dark:fill-slate-300"
                      >
                        {compactAmount(d.revenue)}
                      </text>
                    )}
                    {i % labelEvery === (series.length - 1) % labelEvery && (
                      <text
                        x={cx}
                        y={HEIGHT - 8}
                        textAnchor="middle"
                        className="fill-slate-400 text-[11px] dark:fill-slate-500"
                      >
                        {series.length > 10
                          ? toDate(d.date).toLocaleDateString("fr-FR", { day: "numeric", month: "numeric" })
                          : toDate(d.date).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })}
                      </text>
                    )}
                    {/* Zone de survol : toute la hauteur de la colonne, plus large que la barre. */}
                    <rect
                      x={MARGIN.left + slot * i}
                      y={MARGIN.top}
                      width={slot}
                      height={plotHeight}
                      fill="transparent"
                      tabIndex={0}
                      aria-label={`${label} : ${formatAmount(d.revenue)} Ar, ${d.salesCount} vente(s)`}
                      onMouseEnter={() => setHovered(i)}
                      onFocus={() => setHovered(i)}
                      onBlur={() => setHovered(null)}
                      className="cursor-default outline-none"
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

          {hoveredPoint && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-950"
              style={{ left: tooltipLeft, top: 0 }}
            >
              <p className="font-medium text-slate-900 dark:text-slate-100">
                {toDate(hoveredPoint.date).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                Chiffre d'affaires : <span className="font-medium tabular-nums">{formatAmount(hoveredPoint.revenue)} Ar</span>
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {hoveredPoint.salesCount} vente{hoveredPoint.salesCount > 1 ? "s" : ""}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

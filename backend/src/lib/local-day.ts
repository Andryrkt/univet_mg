export const DAY_MS = 24 * 60 * 60 * 1000;

// Décalage horaire du navigateur : `tzOffset` = Date.getTimezoneOffset() côté
// client (en minutes, ex. -180 à Madagascar). Le serveur tourne en UTC.
export function parseTzOffset(raw: string | null): number {
  const value = Number(raw);
  return Number.isFinite(value) ? Math.round(Math.max(-840, Math.min(840, value))) : 0;
}

// Début (instant UTC) du jour local courant du navigateur.
export function startOfLocalDay(tzOffsetMinutes: number): Date {
  const offsetMs = tzOffsetMinutes * 60 * 1000;
  const localNow = Date.now() - offsetMs;
  return new Date(Math.floor(localNow / DAY_MS) * DAY_MS + offsetMs);
}

// Date locale « AAAA-MM-JJ » d'un instant, pour ce décalage horaire.
export function localDayKey(date: Date, tzOffsetMinutes: number): string {
  return new Date(date.getTime() - tzOffsetMinutes * 60 * 1000).toISOString().slice(0, 10);
}

// Début (instant UTC) du premier jour du mois local courant du navigateur.
export function startOfLocalMonth(tzOffsetMinutes: number): Date {
  const offsetMs = tzOffsetMinutes * 60 * 1000;
  const localNow = new Date(Date.now() - offsetMs);
  return new Date(Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), 1) + offsetMs);
}

export const SUMMARY_PERIODS = ["today", "7d", "month"] as const;
export type SummaryPeriod = (typeof SUMMARY_PERIODS)[number];

// Plage [gte, lt) d'une période de synthèse, aujourd'hui inclus.
export function summaryRange(period: SummaryPeriod, tzOffsetMinutes: number): { gte: Date; lt: Date } {
  const dayStart = startOfLocalDay(tzOffsetMinutes);
  const lt = new Date(dayStart.getTime() + DAY_MS);
  if (period === "7d") return { gte: new Date(dayStart.getTime() - 6 * DAY_MS), lt };
  if (period === "month") return { gte: startOfLocalMonth(tzOffsetMinutes), lt };
  return { gte: dayStart, lt };
}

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

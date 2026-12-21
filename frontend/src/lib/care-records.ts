import type { CareRecord } from "./types";

// Intitulé d'une fiche : le soin du catalogue, sinon l'intitulé libre.
export function careTitle(record: Pick<CareRecord, "service" | "title">): string {
  return record.service?.name ?? record.title ?? "Soin";
}

// Une fiche sans aucune observation (créée à la vente, encore à compléter).
export function careIsEmpty(record: CareRecord): boolean {
  return !record.weightKg && !record.temperature && !record.reason && !record.diagnosis && !record.treatment && !record.notes;
}

// Âge lisible à partir de la date de naissance (« 3 ans », « 7 mois »…).
export function animalAge(birthDate: string | null, now = new Date()): string | null {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) return null;
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
  if (now.getDate() < birth.getDate()) months -= 1;
  if (months < 0) return null;
  if (months < 1) return "moins d'un mois";
  if (months < 24) return `${months} mois`;
  const years = Math.floor(months / 12);
  return `${years} ans`;
}

// Pesées de l'historique, de la plus récente à la plus ancienne.
export function weightHistory(records: CareRecord[]): { date: string; kg: number }[] {
  return records
    .filter((r) => r.weightKg !== null)
    .map((r) => ({ date: r.date, kg: Number(r.weightKg) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

// Valeur d'un champ date-heure local (« AAAA-MM-JJTHH:MM ») pour un instant.
export function toLocalInput(iso: string | Date): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Nombre décimal français (« 12,5 ») sans zéros inutiles.
export function formatDecimal(value: string | number): string {
  return Number(value).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

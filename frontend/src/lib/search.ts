// Texte comparable pour une recherche : minuscules, sans accents
// (« Rakoto Hérilala » est trouvé avec « herilala »).
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Numéro de téléphone réduit à ses chiffres, indicatif de Madagascar remplacé
// par 0 : « +261 34 12 345 67 », « 261341234567 » et « 034 12 345 67 »
// donnent tous « 0341234567 ».
export function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("261") && digits.length > 9 ? `0${digits.slice(3)}` : digits;
}

// Clés de recherche d'un numéro : forme normalisée (0…) et chiffres bruts
// (261…), pour retrouver le client quelle que soit la façon de taper.
export function phoneSearchKey(value: string): string {
  return `${normalizePhone(value)} ${value.replace(/\D/g, "")}`;
}

// Une recherche faite surtout de chiffres (au moins 3) est traitée comme un
// numéro de téléphone.
export function looksLikePhone(query: string): boolean {
  return /^[\d\s+().-]+$/.test(query.trim()) && query.replace(/\D/g, "").length >= 3;
}

// Le client correspond-il à la recherche ? Nom, e-mail (sans accents ni
// majuscules) ou téléphone (quel que soit le format saisi).
export function clientMatches(client: { name: string; phone: string; email?: string | null }, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  if (looksLikePhone(q)) {
    const key = phoneSearchKey(client.phone);
    if (key.includes(normalizePhone(q)) || key.includes(q.replace(/\D/g, ""))) return true;
  }
  const text = normalizeText(q);
  return normalizeText(client.name).includes(text) || normalizeText(client.phone).includes(text) || normalizeText(client.email ?? "").includes(text);
}

// Client existant ayant déjà ce numéro (formats ignorés), pour éviter les
// doublons à la création d'une fiche.
export function findClientWithPhone<T extends { id: string; phone: string }>(clients: T[], phone: string, ignoreId?: string): T | undefined {
  const target = normalizePhone(phone);
  if (target.length < 6) return undefined;
  return clients.find((c) => c.id !== ignoreId && normalizePhone(c.phone) === target);
}

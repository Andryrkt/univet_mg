// Lecture et écriture de CSV pour les tableurs réglés en français :
// séparateur point-virgule, décimales à virgule, UTF-8 avec BOM.

// Cellule texte : guillemets doublés, et apostrophe devant =, +, -, @ pour
// qu'un tableur n'interprète pas un nom saisi comme une formule. Un numéro
// de téléphone (+261 34…) n'est fait que de chiffres et signes : laissé tel quel.
export function csvText(value: string | null | undefined): string {
  let v = (value ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@\t]/.test(v) && !/^[+\-\d\s().]+$/.test(v)) v = `'${v}`;
  return `"${v.replace(/"/g, '""')}"`;
}

// Montant au format français sans séparateur de milliers (1234,5) : reconnu
// comme nombre par Excel et LibreOffice réglés en français.
export function csvAmount(value: unknown): string {
  return String(Number(String(value ?? 0))).replace(".", ",");
}

export function csvResponse(lines: string[], filename: string): Response {
  return new Response(`\uFEFF${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

// Découpe un CSV en lignes de cellules. Séparateur deviné sur la première
// ligne (point-virgule, virgule ou tabulation) ; guillemets et retours à la
// ligne entre guillemets gérés ; BOM et lignes vides ignorés.
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [";", ",", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  const delimiter = counts.reduce((best, c) => (c[1] > best[1] ? c : best), counts[0])[0];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// Nombre saisi à la française : « 1 234,50 », « 1234.5 », « 1 500 Ar ».
export function parseCsvNumber(raw: string): number | null {
  const cleaned = raw.replace(/\s|\u00a0|\u202f/g, "").replace(/ar$/i, "").replace(",", ".");
  if (cleaned === "") return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : NaN;
}

// Oui/non : oui, o, 1, x, vrai, true / non, n, 0, faux, false ; vide = null.
export function parseCsvBoolean(raw: string): boolean | null | "invalid" {
  const v = normalizeHeader(raw);
  if (v === "") return null;
  if (["oui", "o", "1", "x", "vrai", "true", "yes"].includes(v)) return true;
  if (["non", "n", "0", "faux", "false", "no"].includes(v)) return false;
  return "invalid";
}

// En-tête ou valeur comparée sans accents, casse ni espaces superflus.
export function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

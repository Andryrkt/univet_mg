import { normalizeHeader, parseCsvBoolean, parseCsvNumber } from "@/lib/csv";

// Import de produits depuis un CSV : analyse et plan des changements, sans
// écriture. Les colonnes reconnues sont celles de l'export (en-têtes comparés
// sans accents ni casse) ; les colonnes de stock et inconnues sont ignorées.

export const IMPORT_MAX_ROWS = 5000;

type Field = "sku" | "barcode" | "name" | "categoryCode" | "category" | "unit" | "purchasePrice" | "sellingPrice" | "alertThreshold" | "expiryRequired" | "isActive";

const HEADERS: Record<string, Field> = {
  reference: "sku",
  ref: "sku",
  sku: "sku",
  "code-barres": "barcode",
  "code barres": "barcode",
  "code-barre": "barcode",
  "code barre": "barcode",
  ean: "barcode",
  nom: "name",
  produit: "name",
  "code categorie": "categoryCode",
  categorie: "category",
  unite: "unit",
  "unite de stock": "unit",
  "prix d achat": "purchasePrice",
  "prix achat": "purchasePrice",
  "prix de vente": "sellingPrice",
  "prix vente": "sellingPrice",
  "seuil d alerte": "alertThreshold",
  seuil: "alertThreshold",
  "peremption obligatoire": "expiryRequired",
  actif: "isActive",
};

export const FIELD_LABELS: Record<Exclude<Field, "categoryCode">, string> = {
  sku: "référence",
  barcode: "code-barres",
  name: "nom",
  category: "catégorie",
  unit: "unité",
  purchasePrice: "prix d'achat",
  sellingPrice: "prix de vente",
  alertThreshold: "seuil d'alerte",
  expiryRequired: "péremption obligatoire",
  isActive: "actif",
};

export type ImportReference = {
  products: {
    id: string;
    name: string;
    sku: string | null;
    barcode: string | null;
    categoryId: string;
    unitId: string;
    purchasePrice: number;
    sellingPrice: number;
    alertThreshold: number;
    expiryRequired: boolean;
    isActive: boolean;
  }[];
  categories: { id: string; name: string; code: string }[];
  units: { id: string; name: string; symbol: string | null }[];
  sellUnitBarcodes: { barcode: string; label: string }[];
};

export type ProductData = {
  name: string;
  sku: string | null;
  barcode: string | null;
  categoryId: string;
  unitId: string;
  purchasePrice: number;
  sellingPrice: number;
  alertThreshold: number;
  expiryRequired: boolean;
  isActive: boolean;
};

export type ImportRow = {
  line: number; // numéro de ligne dans le fichier (en-tête = 1)
  name: string;
  action: "create" | "update" | "unchanged" | "error";
  productId: string | null;
  changes: string[]; // champs modifiés (mise à jour)
  errors: string[];
  data: ProductData | null;
};

export type ImportPlan = { rows: ImportRow[]; fileErrors: string[] };

export function planProductImport(table: string[][], ref: ImportReference): ImportPlan {
  if (table.length === 0) return { rows: [], fileErrors: ["Le fichier est vide"] };
  const header = table[0].map((h) => HEADERS[normalizeHeader(h)] ?? null);
  const col = (f: Field) => header.indexOf(f);
  const fileErrors: string[] = [];
  if (col("name") < 0) fileErrors.push("Colonne « Nom » introuvable");
  if (table.length - 1 > IMPORT_MAX_ROWS) fileErrors.push(`Au plus ${IMPORT_MAX_ROWS} produits par fichier`);
  if (fileErrors.length > 0) return { rows: [], fileErrors };

  const bySku = new Map(ref.products.filter((p) => p.sku).map((p) => [normalizeHeader(p.sku!), p]));
  const byName = new Map<string, ImportReference["products"]>();
  for (const p of ref.products) {
    const k = normalizeHeader(p.name);
    byName.set(k, [...(byName.get(k) ?? []), p]);
  }
  const categoryByCode = new Map(ref.categories.map((c) => [normalizeHeader(c.code), c]));
  const categoriesByName = new Map<string, ImportReference["categories"]>();
  for (const c of ref.categories) {
    const k = normalizeHeader(c.name);
    categoriesByName.set(k, [...(categoriesByName.get(k) ?? []), c]);
  }
  const unitByKey = new Map<string, ImportReference["units"][number]>();
  for (const u of ref.units) {
    unitByKey.set(normalizeHeader(u.name), u);
    if (u.symbol) unitByKey.set(normalizeHeader(u.symbol), u);
  }

  const productByBarcode = new Map(ref.products.filter((p) => p.barcode).map((p) => [p.barcode!, p]));
  const sellUnitByBarcode = new Map(ref.sellUnitBarcodes.map((s) => [s.barcode, s.label]));
  const seenBarcode = new Map<string, number>();
  const seenSku = new Map<string, number>();
  const seenName = new Map<string, number>();
  const claimedSku = new Map<string, string>(); // référence → produit visé
  const rows: ImportRow[] = [];

  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    // L'export protège =, +, -, @ par une apostrophe (formules) : on la retire.
    const get = (f: Field) => (col(f) >= 0 ? (cells[col(f)] ?? "").trim().replace(/^'(?=[=+\-@])/, "") : null);
    const errors: string[] = [];
    const name = get("name") ?? "";
    const skuRaw = get("sku");
    const sku = skuRaw === null ? undefined : skuRaw === "" ? null : skuRaw;
    if (!name) errors.push("Nom manquant");
    if (name.length > 200) errors.push("Nom trop long");

    // Doublons dans le fichier.
    const nameKey = normalizeHeader(name);
    if (name && seenName.has(nameKey)) errors.push(`Même nom qu'à la ligne ${seenName.get(nameKey)}`);
    if (name) seenName.set(nameKey, line);
    if (sku) {
      const k = normalizeHeader(sku);
      if (seenSku.has(k)) errors.push(`Même référence qu'à la ligne ${seenSku.get(k)}`);
      seenSku.set(k, line);
    }

    // Produit existant : par référence, sinon par nom (s'il est unique).
    let existing = sku ? bySku.get(normalizeHeader(sku)) : undefined;
    if (!existing && name) {
      const sameName = byName.get(nameKey) ?? [];
      if (sameName.length > 1) errors.push("Plusieurs produits portent ce nom : indiquez la référence");
      else if (sameName.length === 1 && (!sku || !sameName[0].sku)) existing = sameName[0];
    }
    if (sku && existing && existing.sku && normalizeHeader(existing.sku) !== normalizeHeader(sku)) {
      existing = undefined;
    }
    if (sku) {
      const owner = bySku.get(normalizeHeader(sku));
      if (owner && owner.id !== existing?.id) errors.push(`Référence déjà utilisée par « ${owner.name} »`);
      const claimed = claimedSku.get(normalizeHeader(sku));
      if (claimed && claimed !== (existing?.id ?? `new-${line}`) && !errors.some((e) => e.startsWith("Même référence")))
        errors.push("Référence attribuée à un autre produit du fichier");
      claimedSku.set(normalizeHeader(sku), existing?.id ?? `new-${line}`);
    }

    // Catégorie : par code, sinon par nom (s'il est unique).
    let categoryId = existing?.categoryId;
    const codeRaw = get("categoryCode");
    const catRaw = get("category");
    if (codeRaw) {
      const c = categoryByCode.get(normalizeHeader(codeRaw));
      if (c) categoryId = c.id;
      else errors.push(`Code catégorie « ${codeRaw} » inconnu`);
    } else if (catRaw) {
      const matches = categoriesByName.get(normalizeHeader(catRaw)) ?? [];
      if (matches.length === 1) categoryId = matches[0].id;
      else if (matches.length > 1) errors.push(`Catégorie « ${catRaw} » ambiguë : indiquez son code`);
      else errors.push(`Catégorie « ${catRaw} » inconnue : créez-la d'abord`);
    }
    if (!categoryId && !errors.some((e) => e.toLowerCase().includes("catégorie"))) errors.push("Catégorie manquante");

    let unitId = existing?.unitId;
    const unitRaw = get("unit");
    if (unitRaw) {
      const u = unitByKey.get(normalizeHeader(unitRaw));
      if (u) unitId = u.id;
      else errors.push(`Unité « ${unitRaw} » inconnue : créez-la d'abord`);
    }
    if (!unitId && !unitRaw) errors.push("Unité manquante");

    const money = (f: "purchasePrice" | "sellingPrice", label: string, fallback: number | undefined) => {
      const raw = get(f);
      if (raw === null || raw === "") return fallback;
      const v = parseCsvNumber(raw);
      if (v === null || Number.isNaN(v) || v < 0 || v > 99_999_999) {
        errors.push(`${label} invalide : « ${raw} »`);
        return fallback;
      }
      return Math.round(v * 100) / 100;
    };
    const purchasePrice = money("purchasePrice", "Prix d'achat", existing?.purchasePrice ?? 0);
    const sellingPrice = money("sellingPrice", "Prix de vente", existing?.sellingPrice);
    if (sellingPrice === undefined && !errors.some((e) => e.startsWith("Prix de vente"))) errors.push("Prix de vente manquant");

    let alertThreshold = existing?.alertThreshold ?? 0;
    const thresholdRaw = get("alertThreshold");
    if (thresholdRaw) {
      const v = parseCsvNumber(thresholdRaw);
      if (v === null || Number.isNaN(v) || !Number.isInteger(v) || v < 0) errors.push(`Seuil invalide : « ${thresholdRaw} »`);
      else alertThreshold = v;
    }
    const bool = (f: "expiryRequired" | "isActive", label: string, fallback: boolean) => {
      const raw = get(f);
      if (raw === null) return fallback;
      const v = parseCsvBoolean(raw);
      if (v === "invalid") {
        errors.push(`${label} : « ${raw} » (attendu oui ou non)`);
        return fallback;
      }
      return v ?? fallback;
    };
    // Code-barres : absent = inchangé, vide = retiré.
    let barcode = existing?.barcode ?? null;
    const barcodeRaw = get("barcode");
    if (barcodeRaw !== null) {
      const code = barcodeRaw.replace(/\s+/g, "");
      if (code === "") barcode = null;
      // Excel transforme un long code en « 3,76012E+12 » : chiffres perdus.
      else if (/^\d+([.,]\d+)?e\+?\d+$/i.test(code)) {
        errors.push("Code-barres déformé par le tableur (notation 3,76E+12) : mettez la colonne au format Texte et ressaisissez-le");
      } else if (!/^[0-9A-Za-z\-.]{3,64}$/.test(code)) errors.push(`Code-barres invalide : « ${barcodeRaw} »`);
      else {
        const owner = productByBarcode.get(code);
        if (owner && owner.id !== existing?.id) errors.push(`Code-barres déjà utilisé par « ${owner.name} »`);
        else if (sellUnitByBarcode.has(code)) errors.push(`Code-barres déjà utilisé par ${sellUnitByBarcode.get(code)}`);
        else if (seenBarcode.has(code)) errors.push(`Même code-barres qu'à la ligne ${seenBarcode.get(code)}`);
        seenBarcode.set(code, line);
        barcode = code;
      }
    }
    const expiryRequired = bool("expiryRequired", "Péremption obligatoire", existing?.expiryRequired ?? false);
    const isActive = bool("isActive", "Actif", existing?.isActive ?? true);

    if (errors.length > 0 || !categoryId || !unitId || sellingPrice === undefined || purchasePrice === undefined) {
      rows.push({ line, name, action: "error", productId: existing?.id ?? null, changes: [], errors, data: null });
      return;
    }
    const data: ProductData = {
      name,
      sku: sku === undefined ? (existing?.sku ?? null) : sku,
      barcode,
      categoryId,
      unitId,
      purchasePrice,
      sellingPrice,
      alertThreshold,
      expiryRequired,
      isActive,
    };
    if (!existing) {
      rows.push({ line, name, action: "create", productId: null, changes: [], errors: [], data });
      return;
    }
    const changes = (Object.keys(FIELD_LABELS) as (keyof typeof FIELD_LABELS)[])
      .filter((f) => {
        const before = f === "category" ? existing!.categoryId : f === "unit" ? existing!.unitId : existing![f];
        const after = f === "category" ? data.categoryId : f === "unit" ? data.unitId : data[f];
        return before !== after;
      })
      .map((f) => FIELD_LABELS[f]);
    rows.push({ line, name, action: changes.length > 0 ? "update" : "unchanged", productId: existing.id, changes, errors: [], data });
  });

  return { rows, fileErrors };
}

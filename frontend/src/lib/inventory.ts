import type { InventoryLine, InventoryStatus } from "./types";

// Calculs de la page d'inventaire. Tant que l'inventaire est en cours, l'écart
// se calcule sur le stock théorique actuel (il peut encore bouger avec les
// ventes) ; une fois validé, sur le stock figé à la validation.

export const inventoryStatusLabel: Record<InventoryStatus, string> = {
  DRAFT: "En cours",
  VALIDATED: "Validé",
  CANCELLED: "Annulé",
};

export function lineExpected(line: InventoryLine, validated: boolean): number {
  return validated ? (line.expectedQuantity ?? line.currentQuantity) : line.currentQuantity;
}

export function lineDifference(line: InventoryLine, validated: boolean): number | null {
  if (validated) return line.difference;
  return line.countedQuantity === null ? null : line.countedQuantity - line.currentQuantity;
}

export function lineCost(line: InventoryLine, validated: boolean): number {
  return Number((validated ? line.unitCost : null) ?? line.product.purchasePrice ?? 0);
}

export type InventoryTotals = {
  lines: number;
  counted: number;
  withDifference: number;
  surplusQuantity: number;
  shortageQuantity: number;
  surplusValue: number;
  shortageValue: number;
  missingExpiry: number; // surplus sans date alors que le produit l'exige
};

export function inventoryTotals(lines: InventoryLine[], validated: boolean): InventoryTotals {
  const t: InventoryTotals = {
    lines: lines.length,
    counted: 0,
    withDifference: 0,
    surplusQuantity: 0,
    shortageQuantity: 0,
    surplusValue: 0,
    shortageValue: 0,
    missingExpiry: 0,
  };
  for (const l of lines) {
    if (l.countedQuantity === null) continue;
    t.counted++;
    const diff = lineDifference(l, validated) ?? 0;
    if (diff === 0) continue;
    t.withDifference++;
    const cost = lineCost(l, validated);
    if (diff > 0) {
      t.surplusQuantity += diff;
      t.surplusValue += diff * cost;
      if (!validated && l.product.expiryRequired && !l.expiryDate) t.missingExpiry++;
    } else {
      t.shortageQuantity += -diff;
      t.shortageValue += -diff * cost;
    }
  }
  return t;
}

export type InventoryLineFilter = "all" | "uncounted" | "counted" | "difference";

export function filterInventoryLines(lines: InventoryLine[], filter: InventoryLineFilter, validated: boolean): InventoryLine[] {
  switch (filter) {
    case "all":
      return lines;
    case "uncounted":
      return lines.filter((l) => l.countedQuantity === null);
    case "counted":
      return lines.filter((l) => l.countedQuantity !== null);
    case "difference":
      return lines.filter((l) => (lineDifference(l, validated) ?? 0) !== 0);
  }
}

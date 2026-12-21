import { useEffect, useState } from "react";
import { api } from "./api";
import { formatAmount } from "./format";

// Réponse de GET /expenses/budgets (tous emplacements).
export type BudgetLine = {
  categoryId: string;
  // la catégorie et ses sous-catégories, dont les dépenses comptent dans ce budget
  categoryIds: string[];
  name: string;
  budget: number;
  spent: number;
  pending: number;
  remaining: number;
  status: "ok" | "warning" | "over";
};

export const BUDGET_WARNING_PERCENT = 80;

// Budgets du mois (`month` vide = mois courant) ; `reload` relance le calcul.
export function useBudgets(month: string, reload = 0) {
  const [items, setItems] = useState<BudgetLine[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const q = new URLSearchParams({ tzOffset: String(new Date().getTimezoneOffset()) });
    if (month) q.set("month", month);
    api
      .get<{ month: string; items: BudgetLine[] }>(`/expenses/budgets?${q.toString()}`)
      .then((d) => {
        if (!cancelled) setItems(d.items);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [month, reload]);
  return items;
}

// État d'un budget en toutes lettres (la couleur de la jauge ne suffit pas).
export function budgetStatusText(line: Pick<BudgetLine, "status" | "spent" | "budget" | "remaining">): string {
  const percent = line.budget > 0 ? Math.round((line.spent / line.budget) * 100) : 0;
  if (line.status === "over") return `⚠ Dépassé de ${formatAmount(-line.remaining)} Ar (${percent} %)`;
  if (line.status === "warning") return `▲ ${percent} % utilisés — reste ${formatAmount(line.remaining)} Ar`;
  return `${percent} % utilisés — reste ${formatAmount(line.remaining)} Ar`;
}

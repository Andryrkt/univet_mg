import { useEffect, useState } from "react";
import { api, ApiError } from "./api";

// Réponse de GET /expenses/report (dépenses annulées exclues).
export type ExpenseMonth = { month: string; amount: number; cash: number; other: number; count: number; previousAmount: number };
export type ExpenseCategoryLine = { categoryId: string; name: string; amount: number; count: number; previous: number };
export type ExpenseReport = {
  months: ExpenseMonth[];
  month: string;
  currentMonth: string;
  total: number;
  previousTotal: number;
  categories: ExpenseCategoryLine[];
};

// « AAAA-MM » décalé de `delta` mois.
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

// « 2026-12 » → « décembre 2026 » (long) ou « déc. » (short).
export function monthLabel(month: string, style: "long" | "short" | "month" = "long"): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(y, m - 1, 15);
  if (style === "short") return date.toLocaleDateString("fr-FR", { month: "short" });
  if (style === "month") return date.toLocaleDateString("fr-FR", { month: "long" });
  return date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

// Charge le rapport ; `month` vide = mois courant.
export function useExpenseReport(params: { months: number; month: string; locationId: string }) {
  const [report, setReport] = useState<ExpenseReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { months, month, locationId } = params;

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const q = new URLSearchParams({ months: String(months), tzOffset: String(new Date().getTimezoneOffset()) });
    if (month) q.set("month", month);
    if (locationId) q.set("locationId", locationId);
    api
      .get<ExpenseReport>(`/expenses/report?${q.toString()}`)
      .then((r) => {
        if (!cancelled) setReport(r);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erreur de chargement");
      });
    return () => {
      cancelled = true;
    };
  }, [months, month, locationId]);

  return { report, error };
}

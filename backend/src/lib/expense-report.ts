// Rapport des dépenses : évolution mois par mois et répartition par catégorie
// d'un mois comparée au mois précédent. Mois « locaux » (fuseau du navigateur,
// tzOffset = Date.getTimezoneOffset() en minutes). Calcul en mémoire : au plus
// 13 mois de dépenses d'un cabinet.

export type ReportExpense = { date: Date; amount: number; method: "CASH" | "OTHER"; categoryId: string };
export type MonthTotal = { month: string; amount: number; cash: number; other: number; count: number; previousAmount: number };
export type CategoryLine = { categoryId: string; name: string; amount: number; count: number; previous: number };

// « AAAA-MM » du mois local contenant l'instant donné.
export function localMonthKey(date: Date, tzOffset: number): string {
  return new Date(date.getTime() - tzOffset * 60 * 1000).toISOString().slice(0, 7);
}

// « AAAA-MM » décalé de `delta` mois.
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

// Instant UTC du début (1er à minuit, heure locale) du mois « AAAA-MM ».
export function localMonthStart(month: string, tzOffset: number): Date {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1) + tzOffset * 60 * 1000);
}

export function isMonthKey(value: string | null | undefined): value is string {
  return !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

// Les `months` derniers mois jusqu'à `lastMonth` inclus, du plus ancien au plus récent.
export function monthWindow(lastMonth: string, months: number): string[] {
  return Array.from({ length: months }, (_, i) => shiftMonth(lastMonth, i - months + 1));
}

export function buildExpenseReport(
  expenses: ReportExpense[],
  categories: Map<string, string>,
  opts: { window: string[]; month: string; tzOffset: number },
): { months: MonthTotal[]; month: string; total: number; previousTotal: number; categories: CategoryLine[] } {
  const round = (n: number) => Math.round(n * 100) / 100;
  const byMonth = new Map<string, { amount: number; cash: number; other: number; count: number }>();
  const previousMonth = shiftMonth(opts.month, -1);
  const byCategory = new Map<string, { amount: number; count: number; previous: number }>();

  for (const e of expenses) {
    const key = localMonthKey(e.date, opts.tzOffset);
    const m = byMonth.get(key) ?? { amount: 0, cash: 0, other: 0, count: 0 };
    m.amount += e.amount;
    if (e.method === "CASH") m.cash += e.amount;
    else m.other += e.amount;
    m.count += 1;
    byMonth.set(key, m);

    if (key === opts.month || key === previousMonth) {
      const c = byCategory.get(e.categoryId) ?? { amount: 0, count: 0, previous: 0 };
      if (key === opts.month) {
        c.amount += e.amount;
        c.count += 1;
      } else c.previous += e.amount;
      byCategory.set(e.categoryId, c);
    }
  }

  const amountOf = (month: string) => round(byMonth.get(month)?.amount ?? 0);
  const months = opts.window.map((month) => {
    const m = byMonth.get(month) ?? { amount: 0, cash: 0, other: 0, count: 0 };
    return {
      month,
      amount: round(m.amount),
      cash: round(m.cash),
      other: round(m.other),
      count: m.count,
      previousAmount: amountOf(shiftMonth(month, -1)),
    };
  });

  // Catégories du mois, plus celles qui avaient des dépenses le mois
  // précédent et n'en ont plus (baisse à zéro). Du plus gros au plus petit.
  const categoryLines = Array.from(byCategory.entries())
    .map(([categoryId, c]) => ({
      categoryId,
      name: categories.get(categoryId) ?? "Catégorie supprimée",
      amount: round(c.amount),
      count: c.count,
      previous: round(c.previous),
    }))
    .sort((a, b) => b.amount - a.amount || b.previous - a.previous || a.name.localeCompare(b.name, "fr"));

  return {
    months,
    month: opts.month,
    total: amountOf(opts.month),
    previousTotal: amountOf(previousMonth),
    categories: categoryLines,
  };
}

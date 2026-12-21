import { Prisma } from "@prisma/client";
import { DAY_MS, parseTzOffset } from "@/lib/local-day";

// Filtres de la liste des dépenses (GET /api/expenses) : search, from, to
// (AAAA-MM-JJ, sur la date de la dépense, dans le fuseau du navigateur via
// tzOffset), categoryId, locationId, method (CASH | OTHER), authorId,
// receipt (with | without : avec ou sans fichier justificatif).
export function buildExpensesWhere(searchParams: URLSearchParams): Prisma.ExpenseWhereInput {
  const search = searchParams.get("search")?.trim();
  const from = searchParams.get("from")?.trim();
  const to = searchParams.get("to")?.trim();
  const categoryId = searchParams.get("categoryId")?.trim();
  const locationId = searchParams.get("locationId")?.trim();
  const method = searchParams.get("method")?.trim();
  const authorId = searchParams.get("authorId")?.trim();
  const receipt = searchParams.get("receipt")?.trim();
  const offsetMs = parseTzOffset(searchParams.get("tzOffset")) * 60 * 1000;
  const localMidnight = (day: string) => new Date(new Date(`${day}T00:00:00.000Z`).getTime() + offsetMs);
  const isDay = (day: string | undefined): day is string => !!day && /^\d{4}-\d{2}-\d{2}$/.test(day);

  return {
    ...(categoryId ? { categoryId } : {}),
    ...(locationId ? { locationId } : {}),
    ...(method === "CASH" || method === "OTHER" ? { method } : {}),
    ...(authorId ? { createdById: authorId } : {}),
    ...(receipt === "with" ? { receiptKey: { not: null } } : receipt === "without" ? { receiptKey: null } : {}),
    ...(search
      ? {
          OR: [
            { category: { name: { contains: search, mode: "insensitive" } } },
            { location: { name: { contains: search, mode: "insensitive" } } },
            { note: { contains: search, mode: "insensitive" } },
            { receiptNumber: { contains: search, mode: "insensitive" } },
            { payeeName: { contains: search, mode: "insensitive" } },
            { supplier: { name: { contains: search, mode: "insensitive" } } },
            { createdBy: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
    ...(isDay(from) || isDay(to)
      ? {
          date: {
            ...(isDay(from) ? { gte: localMidnight(from) } : {}),
            ...(isDay(to) ? { lt: new Date(localMidnight(to).getTime() + DAY_MS) } : {}),
          },
        }
      : {}),
  };
}

import { Prisma } from "@prisma/client";
import { DAY_MS, parseTzOffset } from "@/lib/local-day";

// Filtres de l'historique des ventes, partagés par la liste (GET /api/sales)
// et l'export CSV (GET /api/sales/export) pour qu'ils sélectionnent les mêmes
// ventes : search, from, to (AAAA-MM-JJ), status, locationId, sellerId.
export function buildSalesWhere(searchParams: URLSearchParams): Prisma.SaleWhereInput {
  const search = searchParams.get("search")?.trim();
  const from = searchParams.get("from")?.trim();
  const to = searchParams.get("to")?.trim();
  const status = searchParams.get("status")?.trim();
  const locationId = searchParams.get("locationId")?.trim();
  const sellerId = searchParams.get("sellerId")?.trim();
  // Dates « AAAA-MM-JJ » interprétées dans le fuseau du navigateur (tzOffset
  // = Date.getTimezoneOffset(), en minutes) : sans lui, minuit UTC.
  const offsetMs = parseTzOffset(searchParams.get("tzOffset")) * 60 * 1000;
  const localMidnight = (day: string) => new Date(new Date(`${day}T00:00:00.000Z`).getTime() + offsetMs);

  // Statut : payée / partielle / impayée / avec reste dû (partielle ou
  // impayée) parmi les ventes non annulées, ou annulée.
  const statusWhere: Prisma.SaleWhereInput =
    status === "PAID" || status === "PARTIAL" || status === "UNPAID"
      ? { cancelledAt: null, paymentStatus: status }
      : status === "DUE"
        ? { cancelledAt: null, paymentStatus: { in: ["PARTIAL", "UNPAID"] } }
        : status === "CANCELLED"
          ? { cancelledAt: { not: null } }
          : {};

  return {
    ...statusWhere,
    ...(locationId ? { locationId } : {}),
    ...(sellerId ? { sellerId } : {}),
    ...(search
      ? {
          OR: [
            { client: { name: { contains: search, mode: "insensitive" } } },
            { client: { phone: { contains: search } } },
            { location: { name: { contains: search, mode: "insensitive" } } },
            { seller: { name: { contains: search, mode: "insensitive" } } },
            { animal: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: localMidnight(from) } : {}),
            ...(to ? { lt: new Date(localMidnight(to).getTime() + DAY_MS) } : {}),
          },
        }
      : {}),
  };
}

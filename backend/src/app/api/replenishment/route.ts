import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { DAY_MS, parseTzOffset, startOfLocalDay } from "@/lib/local-day";
import { startOfToday } from "@/lib/stock-batches";
import { REPLENISHMENT_COVER_DAYS, REPLENISHMENT_SALES_DAYS, suggestReplenishment } from "@/lib/replenishment";

// GET /api/replenishment?locationId=&salesDays=30&coverDays=30&tzOffset=
// Produits actifs à réapprovisionner pour un emplacement (Admin/Modérateur) :
// stock vendable, quantité déjà en commande (commandes en attente ou
// partiellement reçues), ventes de la période et quantité suggérée, avec le
// dernier fournisseur et le dernier prix d'achat payé.
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const { searchParams } = new URL(request.url);
    const locationId = searchParams.get("locationId") ?? "";
    const salesDays = Number(searchParams.get("salesDays") ?? 30);
    const coverDays = Number(searchParams.get("coverDays") ?? 30);
    if (!REPLENISHMENT_SALES_DAYS.includes(salesDays)) throw new ApiError(400, "Période de ventes invalide");
    if (!REPLENISHMENT_COVER_DAYS.includes(coverDays)) throw new ApiError(400, "Durée à couvrir invalide");
    const location = await prisma.location.findUnique({ where: { id: locationId } });
    if (!location) throw new ApiError(400, "Emplacement introuvable");

    const since = new Date(startOfLocalDay(parseTzOffset(searchParams.get("tzOffset"))).getTime() - (salesDays - 1) * DAY_MS);

    const [products, stocks, expired, sales, openItems, lastPurchases] = await Promise.all([
      prisma.product.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          sku: true,
          alertThreshold: true,
          purchasePrice: true,
          unit: { select: { name: true, symbol: true } },
          category: { select: { name: true, code: true } },
        },
      }),
      prisma.productStock.findMany({ where: { locationId }, select: { productId: true, quantity: true, alertThreshold: true } }),
      prisma.productBatch.groupBy({
        by: ["productId"],
        where: { locationId, quantityRemaining: { gt: 0 }, expiryDate: { lt: startOfToday() } },
        _sum: { quantityRemaining: true },
      }),
      prisma.saleItem.groupBy({
        by: ["productId"],
        where: { sale: { locationId, cancelledAt: null, createdAt: { gte: since } } },
        _sum: { baseQuantity: true },
      }),
      prisma.purchaseOrderItem.findMany({
        where: { purchaseOrder: { locationId, status: { in: ["PENDING", "PARTIALLY_RECEIVED"] } } },
        select: { productId: true, quantityOrdered: true, quantityReceived: true },
      }),
      // Dernière commande (non annulée) de chaque produit, tous emplacements.
      prisma.$queryRaw<{ productId: string; supplierId: string; supplierName: string; unitPrice: unknown; orderDate: Date }[]>`
        SELECT DISTINCT ON (i."productId") i."productId", o."supplierId", s."name" AS "supplierName", i."unitPrice", o."orderDate"
        FROM "PurchaseOrderItem" i
        JOIN "PurchaseOrder" o ON o."id" = i."purchaseOrderId"
        JOIN "Supplier" s ON s."id" = o."supplierId"
        WHERE o."status" <> 'CANCELLED'
        ORDER BY i."productId", o."orderDate" DESC`,
    ]);

    const stockOf = new Map(stocks.map((s) => [s.productId, s.quantity]));
    const thresholdOf = new Map(stocks.filter((s) => s.alertThreshold !== null).map((s) => [s.productId, s.alertThreshold as number]));
    const expiredOf = new Map(expired.map((e) => [e.productId, e._sum.quantityRemaining ?? 0]));
    const soldOf = new Map(sales.map((s) => [s.productId, s._sum.baseQuantity ?? 0]));
    const incomingOf = new Map<string, number>();
    for (const i of openItems) {
      incomingOf.set(i.productId, (incomingOf.get(i.productId) ?? 0) + Math.max(0, i.quantityOrdered - i.quantityReceived));
    }
    const lastOf = new Map(lastPurchases.map((l) => [l.productId, l]));

    const rows = products
      .map((p) => {
        const total = stockOf.get(p.id) ?? 0;
        const sellable = Math.max(0, total - (expiredOf.get(p.id) ?? 0));
        const incoming = incomingOf.get(p.id) ?? 0;
        const sold = soldOf.get(p.id) ?? 0;
        // Seuil de l'emplacement s'il est défini, sinon celui du produit.
        const alertThreshold = thresholdOf.get(p.id) ?? p.alertThreshold;
        const r = suggestReplenishment({ sellable, incoming, sold, salesDays, coverDays, alertThreshold });
        const last = lastOf.get(p.id);
        return {
          productId: p.id,
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          category: p.category,
          alertThreshold,
          purchasePrice: Number(String(p.purchasePrice)),
          sellable,
          incoming,
          sold,
          dailySales: r.dailySales,
          coverage: r.coverage,
          suggested: r.suggested,
          lastSupplier: last ? { id: last.supplierId, name: last.supplierName } : null,
          lastUnitPrice: last ? Number(String(last.unitPrice)) : null,
          lastOrderDate: last?.orderDate ?? null,
        };
      })
      .filter((r) => r.suggested > 0)
      // Les plus urgents d'abord : rupture, puis couverture la plus courte.
      .sort((a, b) => (a.coverage ?? (a.sellable + a.incoming > 0 ? 1e9 : -1)) - (b.coverage ?? (b.sellable + b.incoming > 0 ? 1e9 : -1)) || a.name.localeCompare(b.name, "fr"));

    return NextResponse.json({ location: { id: location.id, name: location.name }, salesDays, coverDays, rows });
  } catch (error) {
    return handleApiError(error);
  }
}

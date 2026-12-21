import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { COUNTED_EXPENSE } from "@/lib/expense-status";
import { requireUser, handleApiError } from "@/lib/api-helpers";
import { startOfToday } from "@/lib/stock-batches";
import { computeCashSessionTotals } from "@/lib/cash-session-totals";
import { DAY_MS, SUMMARY_PERIODS, parseTzOffset, summaryRange, type SummaryPeriod } from "@/lib/local-day";

const SETTINGS_ID = "singleton";

type LowStockAlert = {
  productId: string;
  productName: string;
  locationId: string | null;
  locationName: string | null;
  quantity: number;
  expiredQuantity: number;
  alertThreshold: number;
};

function toNumber(value: { toString(): string } | null | undefined): number {
  return value ? Number(value.toString()) : 0;
}

// Indicateurs du tableau de bord, calculés côté serveur (sans charger tout
// l'historique des ventes dans le navigateur).
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const { searchParams } = new URL(request.url);
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));
    // Période des chiffres de synthèse : aujourd'hui (défaut), 7 derniers jours
    // ou mois en cours. Caisses, créances et alertes restent l'état actuel.
    const rawPeriod = searchParams.get("period");
    const period: SummaryPeriod = SUMMARY_PERIODS.includes(rawPeriod as SummaryPeriod) ? (rawPeriod as SummaryPeriod) : "today";
    const range = summaryRange(period, tzOffset);
    // Filtre facultatif par emplacement (absent = tous les emplacements).
    const locationId = searchParams.get("locationId") || undefined;
    const saleLocation = locationId ? { locationId } : {};
    const saleLocationSql = locationId ? Prisma.sql`AND s."locationId" = ${locationId}` : Prisma.empty;

    const settings =
      (await prisma.clinicSettings.findUnique({ where: { id: SETTINGS_ID } })) ??
      (await prisma.clinicSettings.create({ data: { id: SETTINGS_ID } }));

    const expiredBefore = startOfToday();
    const expiryLimit = new Date(expiredBefore.getTime() + settings.expiryAlertDays * DAY_MS);

    const [salesToday, payments, cancelledPayments, expensesToday, products, lastSales] = await Promise.all([
      // Ventes annulées exclues du nombre de ventes et du chiffre d'affaires.
      prisma.sale.aggregate({ where: { createdAt: range, cancelledAt: null, ...saleLocation }, _count: true, _sum: { totalAmount: true } }),
      // Encaissé : même règle que la caisse (tout paiement reçu sur la période).
      prisma.payment.groupBy({ by: ["method"], where: { createdAt: range, sale: saleLocation }, _sum: { amount: true } }),
      prisma.payment.aggregate({ where: { createdAt: range, sale: { cancelledAt: { not: null }, ...saleLocation } }, _sum: { amount: true } }),
      // Dépenses annulées, à valider ou refusées exclues.
      prisma.expense.aggregate({ where: { date: range, ...COUNTED_EXPENSE, ...saleLocation }, _sum: { amount: true } }),
      prisma.product.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          alertThreshold: true,
          createdAt: true,
          stocks: { where: { location: { isActive: true } }, select: { quantity: true, alertThreshold: true, locationId: true, location: { select: { name: true } } } },
          batches: {
            where: { quantityRemaining: { gt: 0 }, expiryDate: { not: null, lte: expiryLimit }, ...saleLocation },
            select: { id: true, locationId: true, expiryDate: true, quantityRemaining: true, location: { select: { name: true } } },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.$queryRaw<{ productId: string; lastSale: Date }[]>`
        SELECT si."productId", MAX(s."createdAt") AS "lastSale"
        FROM "SaleItem" si JOIN "Sale" s ON s."id" = si."saleId"
        WHERE s."cancelledAt" IS NULL ${saleLocationSql}
        GROUP BY si."productId"`,
    ]);

    // État des caisses : pour chaque emplacement actif, la session ouverte (avec
    // les espèces attendues à cet instant) ou la date de la dernière clôture.
    const locations = await prisma.location.findMany({
      where: { isActive: true, ...(locationId ? { id: locationId } : {}) },
      select: {
        id: true,
        name: true,
        cashSessions: {
          orderBy: { openedAt: "desc" },
          take: 1,
          select: {
            openedAt: true,
            closedAt: true,
            openingAmount: true,
            difference: true,
            openedBy: { select: { name: true } },
          },
        },
      },
      orderBy: { name: "asc" },
    });
    const cashRegisters = await Promise.all(
      locations.map(async (l) => {
        const last = l.cashSessions[0];
        if (!last || last.closedAt) {
          return {
            locationId: l.id,
            locationName: l.name,
            open: false as const,
            lastClosedAt: last?.closedAt?.toISOString() ?? null,
            lastDifference: last ? toNumber(last.difference) : null,
          };
        }
        const totals = await computeCashSessionTotals(prisma, { locationId: l.id, openedAt: last.openedAt });
        const openingAmount = toNumber(last.openingAmount);
        const cashCollected = toNumber(totals.cashPayments);
        const cashExpenses = toNumber(totals.cashExpenses);
        return {
          locationId: l.id,
          locationName: l.name,
          open: true as const,
          openedAt: last.openedAt.toISOString(),
          openedBy: last.openedBy.name,
          openingAmount,
          cashCollected,
          cashExpenses,
          expectedCash: openingAmount + cashCollected - cashExpenses,
          otherCollected: toNumber(totals.otherPayments),
        };
      })
    );

    // Dépenses de vendeurs en attente de validation (Admin/Modérateur seulement).
    const pendingExpenses =
      user.role === "SELLER"
        ? null
        : await prisma.expense
            .aggregate({
              where: { approvalStatus: "PENDING", cancelledAt: null, ...saleLocation },
              _count: true,
              _sum: { amount: true },
            })
            .then((p) => ({ count: p._count, amount: toNumber(p._sum.amount) }));

    // Créances clients : ventes non annulées pas entièrement payées.
    const unpaidWhere = { cancelledAt: null, paymentStatus: { in: ["PARTIAL" as const, "UNPAID" as const] }, ...saleLocation };
    const [unpaidTotals, unpaidClients, oldestUnpaid] = await Promise.all([
      prisma.sale.aggregate({ where: unpaidWhere, _count: true, _sum: { totalAmount: true, amountPaid: true } }),
      prisma.sale.groupBy({ by: ["clientId"], where: unpaidWhere }),
      prisma.sale.findMany({
        where: unpaidWhere,
        orderBy: { createdAt: "asc" },
        take: 5,
        select: {
          id: true,
          createdAt: true,
          totalAmount: true,
          amountPaid: true,
          client: { select: { name: true } },
          location: { select: { name: true } },
        },
      }),
    ]);
    const receivables = {
      total: toNumber(unpaidTotals._sum.totalAmount) - toNumber(unpaidTotals._sum.amountPaid),
      salesCount: unpaidTotals._count,
      clientsCount: unpaidClients.length,
      oldest: oldestUnpaid.map((sale) => ({
        saleId: sale.id,
        createdAt: sale.createdAt.toISOString(),
        clientName: sale.client.name,
        locationName: sale.location.name,
        remaining: toNumber(sale.totalAmount) - toNumber(sale.amountPaid),
      })),
    };

    // Bénéfice de la période (Admin/Modérateur seulement : repose sur le prix
    // d'achat). Coût des produits vendus = quantités sorties du stock par les
    // ventes non annulées de la période (en unité de stock, donc conversions des
    // unités de vente incluses) × prix d'achat actuel du produit.
    let profit: { revenue: number; costOfGoods: number; grossMargin: number; expenses: number; net: number; productsWithoutCost: number } | null =
      null;
    if (user.role !== "SELLER") {
      const [cost] = await prisma.$queryRaw<{ cost: unknown; withoutCost: bigint }[]>`
        SELECT COALESCE(SUM(-m."quantity" * p."purchasePrice"), 0) AS "cost",
               COUNT(DISTINCT p."id") FILTER (WHERE p."purchasePrice" = 0) AS "withoutCost"
        FROM "StockMovement" m
        JOIN "Sale" s ON s."id" = m."referenceId"
        JOIN "Product" p ON p."id" = m."productId"
        WHERE m."type" IN ('SALE', 'SALE_RETURN') AND m."referenceType" = 'Sale'
          AND s."cancelledAt" IS NULL AND s."createdAt" >= ${range.gte} AND s."createdAt" < ${range.lt} ${saleLocationSql}`;
      const revenue = toNumber(salesToday._sum.totalAmount);
      const costOfGoods = Number(String(cost?.cost ?? 0));
      const expenses = toNumber(expensesToday._sum.amount);
      profit = {
        revenue,
        costOfGoods,
        grossMargin: revenue - costOfGoods,
        expenses,
        net: revenue - costOfGoods - expenses,
        productsWithoutCost: Number(cost?.withoutCost ?? 0),
      };
    }

    const cash = toNumber(payments.find((p) => p.method === "CASH")?._sum.amount);
    const other = toNumber(payments.find((p) => p.method === "OTHER")?._sum.amount);

    // Stock bas : sur le stock vendable (lots périmés déduits). Un produit
    // encore jamais entré en stock est signalé une fois, sans emplacement.
    const lowStock = products.flatMap((p): LowStockAlert[] => {
      if (p.stocks.length === 0) {
        return [{ productId: p.id, productName: p.name, locationId: null, locationName: null, quantity: 0, expiredQuantity: 0, alertThreshold: p.alertThreshold }];
      }
      return p.stocks
        .filter((s) => !locationId || s.locationId === locationId)
        .map((s) => {
          const expiredQuantity = p.batches
            .filter((b) => b.locationId === s.locationId && b.expiryDate! < expiredBefore)
            .reduce((sum, b) => sum + b.quantityRemaining, 0);
          return {
            productId: p.id,
            productName: p.name,
            locationId: s.locationId,
            locationName: s.location.name,
            quantity: Math.max(s.quantity - expiredQuantity, 0),
            expiredQuantity,
            // Seuil propre à l'emplacement s'il est défini, sinon celui du produit.
            alertThreshold: s.alertThreshold ?? p.alertThreshold,
          };
        })
        .filter((a) => a.quantity <= a.alertThreshold);
    });

    const expiring = products
      .flatMap((p) =>
        p.batches.map((b) => ({
          batchId: b.id,
          productId: p.id,
          productName: p.name,
          locationId: b.locationId,
          locationName: b.location.name,
          quantity: b.quantityRemaining,
          expiryDate: b.expiryDate!.toISOString(),
          daysLeft: Math.round((b.expiryDate!.getTime() - expiredBefore.getTime()) / DAY_MS),
        }))
      )
      .sort((a, b) => a.daysLeft - b.daysLeft);

    const lastSaleByProduct = new Map(lastSales.map((r) => [r.productId, new Date(r.lastSale)]));
    const slowWindowStart = new Date(Date.now() - settings.slowMovingDays * DAY_MS);
    const slowMoving = products
      .filter((p) => p.createdAt <= slowWindowStart)
      .filter((p) => !locationId || p.stocks.some((s) => s.locationId === locationId))
      .filter((p) => {
        const last = lastSaleByProduct.get(p.id);
        return !last || last < slowWindowStart;
      })
      .map((p) => ({ productId: p.id, productName: p.name, lastSaleDate: lastSaleByProduct.get(p.id)?.toISOString() ?? null }))
      .sort((a, b) => (a.lastSaleDate ?? "").localeCompare(b.lastSaleDate ?? ""));

    return NextResponse.json({
      summary: {
        period,
        from: range.gte.toISOString(),
        salesCount: salesToday._count,
        revenue: toNumber(salesToday._sum.totalAmount),
        collected: { total: cash + other, cash, other, onCancelledSales: toNumber(cancelledPayments._sum.amount) },
        expenses: toNumber(expensesToday._sum.amount),
        profit,
      },
      activeProductsCount: products.length,
      cashRegisters,
      receivables,
      pendingExpenses,
      lowStock,
      expiring,
      slowMoving,
      settings: { expiryAlertDays: settings.expiryAlertDays, slowMovingDays: settings.slowMovingDays },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

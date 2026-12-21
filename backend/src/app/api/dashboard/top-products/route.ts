import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError } from "@/lib/api-helpers";
import { DAY_MS, parseTzOffset, startOfLocalDay } from "@/lib/local-day";

const ALLOWED_DAYS = [7, 30];
const LIMIT = 5;

// Produits les plus vendus sur les `days` derniers jours (aujourd'hui inclus,
// ventes annulées exclues), classés par chiffre d'affaires. La quantité vient
// des sorties de stock des ventes : elle est en unité de stock du produit,
// ventes à la boîte converties.
export async function GET(request: Request) {
  try {
    await requireUser(request);
    const { searchParams } = new URL(request.url);
    const requested = Number(searchParams.get("days"));
    const days = ALLOWED_DAYS.includes(requested) ? requested : 7;
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));
    const locationId = searchParams.get("locationId") || undefined;
    const saleLocationSql = locationId ? Prisma.sql`AND s."locationId" = ${locationId}` : Prisma.empty;

    const end = new Date(startOfLocalDay(tzOffset).getTime() + DAY_MS);
    const start = new Date(end.getTime() - days * DAY_MS);

    const [rows, totals] = await Promise.all([
      prisma.$queryRaw<
        { productId: string; name: string; unitName: string; unitSymbol: string | null; revenue: unknown; salesCount: bigint; quantity: unknown }[]
      >`
        WITH rev AS (
          SELECT si."productId", SUM(si."subtotal") AS "revenue", COUNT(DISTINCT si."saleId") AS "salesCount"
          FROM "SaleItem" si JOIN "Sale" s ON s."id" = si."saleId"
          WHERE s."cancelledAt" IS NULL AND s."createdAt" >= ${start} AND s."createdAt" < ${end} ${saleLocationSql}
          GROUP BY si."productId"
        ), qty AS (
          SELECT m."productId", SUM(-m."quantity") AS "quantity"
          FROM "StockMovement" m JOIN "Sale" s ON s."id" = m."referenceId"
          WHERE m."type" IN ('SALE', 'SALE_RETURN') AND m."referenceType" = 'Sale'
            AND s."cancelledAt" IS NULL AND s."createdAt" >= ${start} AND s."createdAt" < ${end} ${saleLocationSql}
          GROUP BY m."productId"
        )
        SELECT p."id" AS "productId", p."name", u."name" AS "unitName", u."symbol" AS "unitSymbol",
               rev."revenue", rev."salesCount", COALESCE(qty."quantity", 0) AS "quantity"
        FROM rev
        JOIN "Product" p ON p."id" = rev."productId"
        JOIN "Unit" u ON u."id" = p."unitId"
        LEFT JOIN qty ON qty."productId" = rev."productId"
        ORDER BY rev."revenue" DESC, p."name" ASC
        LIMIT ${LIMIT}`,
      prisma.sale.aggregate({ where: { cancelledAt: null, createdAt: { gte: start, lt: end }, ...(locationId ? { locationId } : {}) }, _sum: { totalAmount: true, discountAmount: true } }),
    ]);

    return NextResponse.json({
      days,
      // Avant remise, comme le chiffre de chaque produit (somme de ses lignes) :
      // les parts restent cohérentes.
      totalRevenue: Number(String(totals._sum.totalAmount ?? 0)) + Number(String(totals._sum.discountAmount ?? 0)),
      products: rows.map((r) => ({
        productId: r.productId,
        name: r.name,
        unit: r.unitSymbol ?? r.unitName,
        revenue: Number(String(r.revenue)),
        quantity: Number(String(r.quantity)),
        salesCount: Number(r.salesCount),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

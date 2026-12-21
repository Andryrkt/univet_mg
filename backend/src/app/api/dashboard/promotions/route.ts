import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError } from "@/lib/api-helpers";
import { DAY_MS, localDayKey, parseTzOffset } from "@/lib/local-day";
import { promotionDayKey } from "@/lib/sale-pricing";

// Promotions à venir dans ce nombre de jours, terminées depuis ce nombre de jours.
const UPCOMING_DAYS = 14;
const ENDED_DAYS = 7;
const PRODUCTS_SHOWN = 4;

// GET /api/dashboard/promotions?locationId=&tzOffset= — promotions en cours,
// à venir et terminées récemment (à cet emplacement ou partout), avec les
// ventes faites au prix promo depuis leur début.
//
// Une ligne de vente ne garde pas l'identifiant de la promotion : elle lui est
// attribuée par la remise retenue (source PROMOTION, libellé = nom de la
// promotion), le produit, la période et l'emplacement de la promotion.
export async function GET(request: Request) {
  try {
    await requireUser(request);
    const { searchParams } = new URL(request.url);
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));
    const locationId = searchParams.get("locationId") || undefined;

    // Les dates de promotion sont des jours (minuit UTC du jour local).
    const todayKey = localDayKey(new Date(), tzOffset);
    const today = new Date(`${todayKey}T00:00:00.000Z`);
    const dayShift = (days: number) => new Date(today.getTime() + days * DAY_MS);
    // Début, en instant réel, du jour local `key`.
    const localStart = (day: Date) => new Date(day.getTime() + tzOffset * 60 * 1000);

    const promotions = await prisma.promotion.findMany({
      where: {
        isActive: true,
        startsAt: { lte: dayShift(UPCOMING_DAYS) },
        endsAt: { gte: dayShift(-ENDED_DAYS) },
        ...(locationId ? { OR: [{ locationId: null }, { locationId }] } : {}),
      },
      include: {
        location: { select: { id: true, name: true } },
        items: {
          select: {
            productId: true,
            percent: true,
            price: true,
            product: { select: { name: true, unit: { select: { name: true } } } },
            sellUnit: { select: { unit: { select: { name: true } } } },
          },
        },
      },
      orderBy: [{ endsAt: "asc" }, { name: "asc" }],
    });

    const results = await Promise.all(
      promotions.map(async (p) => {
        const status = p.startsAt > today ? "upcoming" : p.endsAt < today ? "ended" : "active";
        const productIds = Array.from(new Set(p.items.map((i) => i.productId)));
        let stats = { salesCount: 0, revenue: 0, discount: 0 };
        if (status !== "upcoming" && productIds.length > 0) {
          const from = localStart(p.startsAt);
          const to = localStart(new Date(Math.min(p.endsAt.getTime(), today.getTime()) + DAY_MS));
          const promoLocation = p.locationId ? Prisma.sql`AND s."locationId" = ${p.locationId}` : Prisma.empty;
          const filterLocation = locationId ? Prisma.sql`AND s."locationId" = ${locationId}` : Prisma.empty;
          const [row] = await prisma.$queryRaw<{ salesCount: bigint; revenue: unknown; discount: unknown }[]>`
            SELECT COUNT(DISTINCT si."saleId") AS "salesCount",
                   COALESCE(SUM(si."subtotal"), 0) AS "revenue",
                   COALESCE(SUM((si."listUnitPrice" - si."unitPrice") * si."quantity"), 0) AS "discount"
            FROM "SaleItem" si
            JOIN "Sale" s ON s."id" = si."saleId"
            WHERE si."discountSource" = 'PROMOTION'
              AND si."discountLabel" = ${p.name}
              AND si."productId" IN (${Prisma.join(productIds)})
              AND s."cancelledAt" IS NULL
              AND s."createdAt" >= ${from} AND s."createdAt" < ${to}
              ${promoLocation} ${filterLocation}
          `;
          stats = {
            salesCount: Number(row?.salesCount ?? 0),
            revenue: Number(String(row?.revenue ?? 0)),
            discount: Number(String(row?.discount ?? 0)),
          };
        }
        return {
          id: p.id,
          name: p.name,
          status,
          startsAt: promotionDayKey(p.startsAt),
          endsAt: promotionDayKey(p.endsAt),
          // jours restants (aujourd'hui compris) ou avant le début
          daysLeft: Math.round((p.endsAt.getTime() - today.getTime()) / DAY_MS) + 1,
          daysUntil: Math.round((p.startsAt.getTime() - today.getTime()) / DAY_MS),
          location: p.location,
          productCount: productIds.length,
          products: p.items.slice(0, PRODUCTS_SHOWN).map((i) => ({
            productId: i.productId,
            name: i.product.name,
            unit: i.sellUnit?.unit.name ?? (i.price !== null ? i.product.unit.name : null),
            percent: i.percent === null ? null : Number(String(i.percent)),
            price: i.price === null ? null : Number(String(i.price)),
          })),
          stats,
        };
      }),
    );

    return NextResponse.json({
      today: todayKey,
      active: results.filter((p) => p.status === "active"),
      upcoming: results.filter((p) => p.status === "upcoming").sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      ended: results.filter((p) => p.status === "ended").sort((a, b) => b.endsAt.localeCompare(a.endsAt)),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

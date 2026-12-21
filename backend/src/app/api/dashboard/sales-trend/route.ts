import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError } from "@/lib/api-helpers";
import { DAY_MS, localDayKey, parseTzOffset, startOfLocalDay } from "@/lib/local-day";

const ALLOWED_DAYS = [7, 30];

// Chiffre d'affaires et nombre de ventes par jour (jour local du navigateur)
// sur les `days` derniers jours, aujourd'hui inclus, ventes annulées exclues,
// avec le total de la période précédente de même durée pour comparaison.
export async function GET(request: Request) {
  try {
    await requireUser(request);
    const { searchParams } = new URL(request.url);
    const requested = Number(searchParams.get("days"));
    const days = ALLOWED_DAYS.includes(requested) ? requested : 7;
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));
    const locationId = searchParams.get("locationId") || undefined;
    const locationSql = locationId ? Prisma.sql`AND "locationId" = ${locationId}` : Prisma.empty;

    const end = new Date(startOfLocalDay(tzOffset).getTime() + DAY_MS);
    const start = new Date(end.getTime() - days * DAY_MS);
    const previousStart = new Date(start.getTime() - days * DAY_MS);

    const [rows, previous] = await Promise.all([
      prisma.$queryRaw<{ day: string; revenue: unknown; count: bigint }[]>`
        SELECT to_char(("createdAt" - make_interval(mins => ${tzOffset}::int))::date, 'YYYY-MM-DD') AS "day",
               SUM("totalAmount") AS "revenue", COUNT(*) AS "count"
        FROM "Sale"
        WHERE "cancelledAt" IS NULL AND "createdAt" >= ${start} AND "createdAt" < ${end} ${locationSql}
        GROUP BY 1`,
      prisma.sale.aggregate({
        where: { cancelledAt: null, createdAt: { gte: previousStart, lt: start }, ...(locationId ? { locationId } : {}) },
        _count: true,
        _sum: { totalAmount: true },
      }),
    ]);

    const byDay = new Map(rows.map((r) => [r.day, r]));
    const series = Array.from({ length: days }, (_, i) => {
      const day = localDayKey(new Date(start.getTime() + i * DAY_MS), tzOffset);
      const row = byDay.get(day);
      return { date: day, revenue: row ? Number(String(row.revenue)) : 0, salesCount: row ? Number(row.count) : 0 };
    });

    return NextResponse.json({
      days,
      series,
      total: { revenue: series.reduce((sum, d) => sum + d.revenue, 0), salesCount: series.reduce((sum, d) => sum + d.salesCount, 0) },
      previous: { revenue: Number(String(previous._sum.totalAmount ?? 0)), salesCount: previous._count },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

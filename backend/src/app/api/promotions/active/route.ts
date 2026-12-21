import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { loadActivePromotionItems, promotionDayKey } from "@/lib/sale-pricing";

// GET /api/promotions/active?locationId=&tzOffset= — produits en promotion
// aujourd'hui à cet emplacement (tous les rôles : aperçu du point de vente).
// ?tous=1 : promotions du jour de tous les emplacements (badges de la page Produits).
export async function GET(request: Request) {
  try {
    await requireUser(request);
    const { searchParams } = new URL(request.url);
    const locationId = searchParams.get("tous") === "1" ? null : (searchParams.get("locationId") ?? "");
    const items = await loadActivePromotionItems(prisma, locationId, parseTzOffset(searchParams.get("tzOffset")));
    return NextResponse.json(
      items.map((i) => ({
        productId: i.productId,
        sellUnitId: i.sellUnitId,
        percent: i.percent === null ? null : Number(String(i.percent)),
        price: i.price === null ? null : Number(String(i.price)),
        promotionName: i.promotionName,
        promotionId: i.promotionId,
        locationId: i.locationId,
        locationName: i.locationName,
        endsAt: promotionDayKey(i.endsAt),
      }))
    );
  } catch (error) {
    return handleApiError(error);
  }
}

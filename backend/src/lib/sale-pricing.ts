import { Prisma, type PrismaClient, type SaleDiscountSource } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";
import { localDayKey } from "@/lib/local-day";

type Db = PrismaClient | Prisma.TransactionClient;

export type ActivePromotionItem = {
  productId: string;
  sellUnitId: string | null;
  percent: Prisma.Decimal | null;
  price: Prisma.Decimal | null;
  promotionName: string;
  promotionId: string;
  locationId: string | null;
  locationName: string | null;
  endsAt: Date;
};

export type PricingContext = {
  loyaltyPercent: number;
  promotions: ActivePromotionItem[];
  role: string;
  sellerMaxDiscountPercent: number;
};

// Date « AAAA-MM-JJ » d'une date de promotion (enregistrée à minuit UTC).
export function promotionDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Produits en promotion aujourd'hui (jour local du navigateur) à cet
// emplacement : promotions actives sur cet emplacement ou sur tous.
// locationId null : promotions du jour de tous les emplacements (page Produits).
export async function loadActivePromotionItems(db: Db, locationId: string | null, tzOffset: number): Promise<ActivePromotionItem[]> {
  const today = new Date(`${localDayKey(new Date(), tzOffset)}T00:00:00.000Z`);
  const promotions = await db.promotion.findMany({
    where: {
      isActive: true,
      startsAt: { lte: today },
      endsAt: { gte: today },
      ...(locationId === null ? {} : { OR: [{ locationId: null }, { locationId }] }),
    },
    include: { items: true, location: { select: { name: true } } },
  });
  return promotions.flatMap((promo) =>
    promo.items.map((item) => ({
      productId: item.productId,
      sellUnitId: item.sellUnitId,
      percent: item.percent,
      price: item.price,
      promotionName: promo.name,
      promotionId: promo.id,
      locationId: promo.locationId,
      locationName: promo.location?.name ?? null,
      endsAt: promo.endsAt,
    }))
  );
}

export async function loadPricingContext(
  db: Db,
  params: { clientId: string; locationId: string; tzOffset: number; role: string }
): Promise<PricingContext> {
  const [client, promotions, settings] = await Promise.all([
    db.client.findUnique({ where: { id: params.clientId }, select: { loyaltyPercent: true } }),
    loadActivePromotionItems(db, params.locationId, params.tzOffset),
    db.clinicSettings.findUnique({ where: { id: "singleton" }, select: { sellerMaxDiscountPercent: true } }),
  ]);
  return {
    loyaltyPercent: Number(String(client?.loyaltyPercent ?? 0)),
    promotions,
    role: params.role,
    sellerMaxDiscountPercent: settings?.sellerMaxDiscountPercent ?? 10,
  };
}

// Remise manuelle en % : entre 0 et 100, et au plus le plafond pour un vendeur.
export function parseManualPercent(ctx: PricingContext, raw: unknown, what: string): number {
  if (raw === undefined || raw === null || raw === "") return 0;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new ApiError(400, `Remise invalide pour ${what} (entre 0 et 100 %)`);
  }
  if (ctx.role === "SELLER" && value > ctx.sellerMaxDiscountPercent) {
    throw new ApiError(403, `Un vendeur peut accorder au plus ${ctx.sellerMaxDiscountPercent} % de remise (${what})`);
  }
  return value;
}

export type LinePrice = {
  listUnitPrice: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  discountSource: SaleDiscountSource | null;
  discountLabel: string | null;
};

// Prix d'une ligne : parmi la promotion du produit, la remise fidélité du
// client et la remise manuelle, seule la plus avantageuse pour le client est
// appliquée (pas de cumul). Prix final arrondi à l'ariary.
export function priceLine(
  ctx: PricingContext,
  line: { productId: string; sellUnitId: string | null; listUnitPrice: Prisma.Decimal; manualPercent: number }
): LinePrice {
  const list = line.listUnitPrice;
  const candidates: { amount: Prisma.Decimal; source: SaleDiscountSource; label: string }[] = [];

  for (const item of ctx.promotions) {
    if (item.productId !== line.productId) continue;
    if (item.percent !== null && (item.sellUnitId === null || item.sellUnitId === line.sellUnitId)) {
      candidates.push({ amount: list.mul(item.percent).div(100), source: "PROMOTION", label: item.promotionName });
    } else if (item.price !== null && item.sellUnitId === line.sellUnitId && item.price.lessThan(list)) {
      candidates.push({ amount: list.sub(item.price), source: "PROMOTION", label: item.promotionName });
    }
  }
  if (ctx.loyaltyPercent > 0) {
    candidates.push({ amount: list.mul(ctx.loyaltyPercent).div(100), source: "LOYALTY", label: `Client fidèle ${ctx.loyaltyPercent} %` });
  }
  if (line.manualPercent > 0) {
    candidates.push({ amount: list.mul(line.manualPercent).div(100), source: "MANUAL", label: `Remise ${line.manualPercent} %` });
  }

  let best: (typeof candidates)[number] | null = null;
  for (const c of candidates) {
    if (c.amount.greaterThan(0) && (!best || c.amount.greaterThan(best.amount))) best = c;
  }
  if (!best) return { listUnitPrice: list, unitPrice: list, discountSource: null, discountLabel: null };
  const unitPrice = Prisma.Decimal.max(list.sub(best.amount).toDecimalPlaces(0), 0);
  return { listUnitPrice: list, unitPrice, discountSource: best.source, discountLabel: best.label };
}

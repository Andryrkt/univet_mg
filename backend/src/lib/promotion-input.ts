import { Prisma, type PrismaClient } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";

type Db = PrismaClient | Prisma.TransactionClient;

// Corps d'une promotion (création ou modification) : nom, période « AAAA-MM-JJ »
// incluse, emplacement facultatif, et produits avec soit un % (toutes unités
// si aucune unité n'est choisie), soit un prix promo pour une unité.
export async function parsePromotionInput(db: Db, body: Record<string, unknown>) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) throw new ApiError(400, "Le nom de la promotion est requis");

  const day = (raw: unknown, label: string) => {
    if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(new Date(`${raw}T00:00:00.000Z`).getTime())) {
      throw new ApiError(400, `${label} invalide (AAAA-MM-JJ)`);
    }
    return new Date(`${raw}T00:00:00.000Z`);
  };
  const startsAt = day(body.startsAt, "Date de début");
  const endsAt = day(body.endsAt, "Date de fin");
  if (endsAt < startsAt) throw new ApiError(400, "La date de fin doit être après la date de début");

  const locationId = typeof body.locationId === "string" && body.locationId ? body.locationId : null;
  if (locationId && !(await db.location.findUnique({ where: { id: locationId }, select: { id: true } }))) {
    throw new ApiError(400, "Emplacement introuvable");
  }

  const rawItems = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [];
  if (rawItems.length === 0) throw new ApiError(400, "Ajoutez au moins un produit à la promotion");

  const seen = new Set<string>();
  const items: { productId: string; sellUnitId: string | null; percent: Prisma.Decimal | null; price: Prisma.Decimal | null }[] = [];
  for (const raw of rawItems) {
    const productId = typeof raw.productId === "string" ? raw.productId : "";
    const product = productId
      ? await db.product.findUnique({ where: { id: productId }, select: { name: true, sellUnits: { select: { id: true } } } })
      : null;
    if (!product) throw new ApiError(400, "Produit introuvable dans la promotion");
    const sellUnitId = typeof raw.sellUnitId === "string" && raw.sellUnitId ? raw.sellUnitId : null;
    if (sellUnitId && !product.sellUnits.some((su) => su.id === sellUnitId)) {
      throw new ApiError(400, `Unité invalide pour « ${product.name} »`);
    }
    const key = `${productId}|${sellUnitId ?? ""}`;
    if (seen.has(key)) throw new ApiError(400, `« ${product.name} » figure deux fois dans la promotion`);
    seen.add(key);

    const hasPercent = raw.percent !== undefined && raw.percent !== null && raw.percent !== "";
    const hasPrice = raw.price !== undefined && raw.price !== null && raw.price !== "";
    if (hasPercent === hasPrice) throw new ApiError(400, `« ${product.name} » : indiquez soit un pourcentage, soit un prix promo`);
    if (hasPercent) {
      const percent = Number(raw.percent);
      if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
        throw new ApiError(400, `« ${product.name} » : pourcentage entre 0 et 100`);
      }
      items.push({ productId, sellUnitId, percent: new Prisma.Decimal(percent), price: null });
    } else {
      const price = Number(raw.price);
      if (!Number.isFinite(price) || price < 0) throw new ApiError(400, `« ${product.name} » : prix promo invalide`);
      items.push({ productId, sellUnitId, percent: null, price: new Prisma.Decimal(price) });
    }
  }

  return { name, startsAt, endsAt, locationId, isActive: body.isActive !== false, items };
}

export const promotionInclude = {
  location: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  items: {
    include: {
      product: { select: { id: true, name: true, sellingPrice: true, unit: { select: { name: true, symbol: true } } } },
      sellUnit: { select: { id: true, sellingPrice: true, unit: { select: { name: true, symbol: true } } } },
    },
  },
} satisfies Prisma.PromotionInclude;

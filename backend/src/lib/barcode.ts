import type { Prisma, PrismaClient } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";

type Db = PrismaClient | Prisma.TransactionClient;

// Code-barres saisi ou scanné : espaces retirés ; vide = aucun.
// undefined = champ absent (ne pas modifier).
export function parseBarcode(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== "string") throw new ApiError(400, "Code-barres invalide");
  const code = raw.replace(/\s+/g, "");
  if (code === "") return null;
  if (!/^[0-9A-Za-z\-.]{3,64}$/.test(code)) {
    throw new ApiError(400, "Code-barres invalide : 3 à 64 chiffres ou lettres, sans espace");
  }
  return code;
}

// Un code-barres ne désigne qu'une chose : un produit (unité de stock) ou une
// unité de vente. `self` = ce qu'on est en train de modifier.
export async function assertBarcodeFree(db: Db, code: string, self: { productId?: string; sellUnitId?: string }) {
  const [product, sellUnit] = await Promise.all([
    db.product.findFirst({ where: { barcode: code }, select: { id: true, name: true } }),
    db.productSellUnit.findFirst({
      where: { barcode: code },
      select: { id: true, product: { select: { name: true } }, unit: { select: { name: true } } },
    }),
  ]);
  if (product && product.id !== self.productId) {
    throw new ApiError(409, `Code-barres déjà utilisé par « ${product.name} »`);
  }
  if (sellUnit && sellUnit.id !== self.sellUnitId) {
    throw new ApiError(409, `Code-barres déjà utilisé par « ${sellUnit.product.name} » (${sellUnit.unit.name})`);
  }
}

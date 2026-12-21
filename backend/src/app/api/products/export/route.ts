import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { startOfToday } from "@/lib/stock-batches";
import { csvAmount, csvResponse, csvText } from "@/lib/csv";

// GET /api/products/export?tzOffset= — catalogue en CSV (tous les rôles ; prix
// d'achat réservé à Admin/Modérateur). Les premières colonnes servent aussi de
// modèle pour l'import ; les colonnes de stock sont ignorées à l'import.
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const showCost = user.role !== "SELLER";
    const tzOffset = parseTzOffset(new URL(request.url).searchParams.get("tzOffset"));

    const [products, locations] = await Promise.all([
      prisma.product.findMany({
        orderBy: { name: "asc" },
        include: {
          category: { select: { name: true, code: true } },
          unit: { select: { name: true } },
          stocks: { select: { locationId: true, quantity: true } },
          batches: {
            where: { quantityRemaining: { gt: 0 }, expiryDate: { lt: startOfToday() } },
            select: { quantityRemaining: true },
          },
        },
      }),
      prisma.location.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    ]);

    const header = [
      "Référence",
      "Code-barres",
      "Nom",
      "Code catégorie",
      "Catégorie",
      "Unité",
      ...(showCost ? ["Prix d'achat"] : []),
      "Prix de vente",
      "Seuil d'alerte",
      "Péremption obligatoire",
      "Actif",
      "Stock vendable",
      "Stock total",
      ...locations.map((l) => `Stock — ${l.name}`),
    ];
    const lines = [header.map(csvText).join(";")];
    for (const p of products) {
      const total = p.stocks.reduce((sum, s) => sum + s.quantity, 0);
      const expired = p.batches.reduce((sum, b) => sum + b.quantityRemaining, 0);
      lines.push(
        [
          csvText(p.sku),
          csvText(p.barcode),
          csvText(p.name),
          csvText(p.category.code),
          csvText(p.category.name),
          csvText(p.unit.name),
          ...(showCost ? [csvAmount(p.purchasePrice)] : []),
          csvAmount(p.sellingPrice),
          String(p.alertThreshold),
          csvText(p.expiryRequired ? "oui" : "non"),
          csvText(p.isActive ? "oui" : "non"),
          String(Math.max(0, total - expired)),
          String(total),
          ...locations.map((l) => String(p.stocks.find((s) => s.locationId === l.id)?.quantity ?? 0)),
        ].join(";")
      );
    }
    const today = new Date(Date.now() - tzOffset * 60 * 1000).toISOString().slice(0, 10);
    return csvResponse(lines, `produits-${today}.csv`);
  } catch (error) {
    return handleApiError(error);
  }
}

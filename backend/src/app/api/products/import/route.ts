import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { parseCsv } from "@/lib/csv";
import { planProductImport } from "@/lib/product-import";

const MAX_SIZE = 2_000_000; // caractères

// POST /api/products/import { csv, apply } (Admin/Modérateur).
// Sans apply : aperçu ligne par ligne (création, mise à jour, inchangé, erreur).
// Avec apply : enregistre tout en une transaction, seulement s'il n'y a aucune erreur.
export async function POST(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    if (typeof body.csv !== "string" || body.csv.trim() === "") throw new ApiError(400, "Fichier vide");
    if (body.csv.length > MAX_SIZE) throw new ApiError(400, "Fichier trop volumineux (2 Mo au plus)");

    const [products, categories, units, sellUnits] = await Promise.all([
      prisma.product.findMany({
        select: {
          id: true,
          name: true,
          sku: true,
          barcode: true,
          categoryId: true,
          unitId: true,
          purchasePrice: true,
          sellingPrice: true,
          alertThreshold: true,
          expiryRequired: true,
          isActive: true,
        },
      }),
      prisma.category.findMany({ select: { id: true, name: true, code: true } }),
      prisma.unit.findMany({ select: { id: true, name: true, symbol: true } }),
      prisma.productSellUnit.findMany({
        where: { barcode: { not: null } },
        select: { barcode: true, product: { select: { name: true } }, unit: { select: { name: true } } },
      }),
    ]);
    const plan = planProductImport(parseCsv(body.csv), {
      products: products.map((p) => ({ ...p, purchasePrice: Number(String(p.purchasePrice)), sellingPrice: Number(String(p.sellingPrice)) })),
      categories,
      units,
      sellUnitBarcodes: sellUnits.map((s) => ({ barcode: s.barcode!, label: `« ${s.product.name} » (${s.unit.name})` })),
    });

    const summary = {
      create: plan.rows.filter((r) => r.action === "create").length,
      update: plan.rows.filter((r) => r.action === "update").length,
      unchanged: plan.rows.filter((r) => r.action === "unchanged").length,
      error: plan.rows.filter((r) => r.action === "error").length,
    };
    const preview = plan.rows.map(({ data, ...r }) => r);

    if (body.apply !== true) return NextResponse.json({ fileErrors: plan.fileErrors, summary, rows: preview, applied: false });

    if (plan.fileErrors.length > 0 || summary.error > 0) throw new ApiError(400, "Corrigez les erreurs du fichier avant d'importer");
    if (summary.create + summary.update === 0) throw new ApiError(400, "Rien à importer");

    await prisma.$transaction(
      async (tx) => {
        for (const r of plan.rows) {
          if (!r.data) continue;
          if (r.action === "create") await tx.product.create({ data: r.data });
          else if (r.action === "update" && r.productId) await tx.product.update({ where: { id: r.productId }, data: r.data });
        }
      },
      { timeout: 60000 }
    );
    return NextResponse.json({ fileErrors: [], summary, rows: preview, applied: true });
  } catch (error) {
    return handleApiError(error);
  }
}

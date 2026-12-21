import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { categoryWithDescendants } from "@/lib/inventory";

// GET /api/inventories — inventaires, du plus récent au plus ancien (Admin/Modérateur).
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const inventories = await prisma.inventory.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        location: { select: { id: true, name: true } },
        category: { select: { id: true, name: true } },
        createdBy: { select: { name: true } },
        validatedBy: { select: { name: true } },
        lines: { select: { countedQuantity: true, difference: true, unitCost: true } },
      },
    });
    return NextResponse.json(
      inventories.map(({ lines, ...inv }) => {
        const withDiff = lines.filter((l) => l.difference !== null && l.difference !== 0);
        return {
          ...inv,
          lineCount: lines.length,
          countedCount: lines.filter((l) => l.countedQuantity !== null).length,
          differenceCount: withDiff.length,
          differenceValue: withDiff.reduce((sum, l) => sum + (l.difference ?? 0) * Number(String(l.unitCost ?? 0)), 0),
        };
      })
    );
  } catch (error) {
    return handleApiError(error);
  }
}

// POST /api/inventories { locationId, categoryId?, note? } — ouvre un inventaire
// (un seul en cours par emplacement). Lignes : produits actifs de la catégorie
// (ou tous), plus les produits désactivés qui ont encore du stock à cet emplacement.
export async function POST(request: Request) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const locationId = typeof body.locationId === "string" ? body.locationId : "";
    const categoryId = typeof body.categoryId === "string" && body.categoryId ? body.categoryId : null;
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;

    const created = await prisma.$transaction(async (tx) => {
      const location = await tx.location.findUnique({ where: { id: locationId } });
      if (!location || !location.isActive) throw new ApiError(400, "Emplacement introuvable ou désactivé");
      if (categoryId && !(await tx.category.findUnique({ where: { id: categoryId } }))) {
        throw new ApiError(400, "Catégorie introuvable");
      }
      const open = await tx.inventory.findFirst({ where: { locationId, status: "DRAFT" } });
      if (open) throw new ApiError(409, `Un inventaire est déjà en cours à « ${location.name} » : terminez-le ou annulez-le d'abord`);

      const categoryIds = categoryId ? await categoryWithDescendants(tx, categoryId) : null;
      const products = await tx.product.findMany({
        where: {
          ...(categoryIds ? { categoryId: { in: categoryIds } } : {}),
          OR: [{ isActive: true }, { stocks: { some: { locationId, quantity: { not: 0 } } } }],
        },
        select: { id: true },
      });
      if (products.length === 0) throw new ApiError(400, "Aucun produit à inventorier");

      return tx.inventory.create({
        data: {
          locationId,
          categoryId,
          note,
          createdById: user.sub,
          lines: { create: products.map((p) => ({ productId: p.id })) },
        },
      });
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

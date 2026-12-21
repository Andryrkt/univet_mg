import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";

// PUT /api/products/[id]/thresholds { thresholds: [{ locationId, alertThreshold }] }
// Seuil d'alerte par emplacement (Admin/Modérateur) ; alertThreshold null =
// revenir au seuil du produit. Seuls les emplacements envoyés sont modifiés.
export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const raw: unknown = body.thresholds;
    if (!Array.isArray(raw) || raw.length > 500) throw new ApiError(400, "Seuils invalides");
    const thresholds = raw.map((r) => {
      const t = r as { locationId?: unknown; alertThreshold?: unknown };
      if (typeof t.locationId !== "string" || !t.locationId) throw new ApiError(400, "Emplacement manquant");
      const value = t.alertThreshold === null || t.alertThreshold === "" || t.alertThreshold === undefined ? null : Number(t.alertThreshold);
      if (value !== null && (!Number.isInteger(value) || value < 0 || value > 1_000_000)) {
        throw new ApiError(400, "Le seuil doit être un entier positif ou nul");
      }
      return { locationId: t.locationId, alertThreshold: value };
    });

    await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: params.id }, select: { id: true } });
      if (!product) throw new ApiError(404, "Produit introuvable");
      const count = await tx.location.count({ where: { id: { in: thresholds.map((t) => t.locationId) } } });
      if (count !== new Set(thresholds.map((t) => t.locationId)).size) throw new ApiError(400, "Emplacement introuvable");
      for (const t of thresholds) {
        if (t.alertThreshold === null) {
          // Pas de ligne de stock à créer juste pour effacer un seuil.
          await tx.productStock.updateMany({
            where: { productId: params.id, locationId: t.locationId },
            data: { alertThreshold: null },
          });
        } else {
          await tx.productStock.upsert({
            where: { productId_locationId: { productId: params.id, locationId: t.locationId } },
            create: { productId: params.id, locationId: t.locationId, quantity: 0, alertThreshold: t.alertThreshold },
            update: { alertThreshold: t.alertThreshold },
          });
        }
      }
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

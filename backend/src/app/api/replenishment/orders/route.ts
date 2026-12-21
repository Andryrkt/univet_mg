import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";

type Line = { productId: string; supplierId: string; quantity: number; unitPrice: number };

// POST /api/replenishment/orders { locationId, lines: [{ productId, supplierId, quantity, unitPrice }] }
// Crée en une fois une commande fournisseur par fournisseur (Admin/Modérateur).
export async function POST(request: Request) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const locationId = typeof body.locationId === "string" ? body.locationId : "";
    const rawLines: unknown = body.lines;
    if (!Array.isArray(rawLines) || rawLines.length === 0) throw new ApiError(400, "Aucun produit à commander");
    if (rawLines.length > 1000) throw new ApiError(400, "Trop de lignes");

    const lines: Line[] = rawLines.map((raw) => {
      const l = raw as Record<string, unknown>;
      const quantity = Number(l.quantity);
      const unitPrice = Number(l.unitPrice);
      if (typeof l.productId !== "string" || !l.productId) throw new ApiError(400, "Produit manquant");
      if (typeof l.supplierId !== "string" || !l.supplierId) throw new ApiError(400, "Choisissez un fournisseur pour chaque produit");
      if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000) {
        throw new ApiError(400, "Chaque quantité doit être un entier supérieur à 0");
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 99_999_999) throw new ApiError(400, "Prix d'achat invalide");
      return { productId: l.productId, supplierId: l.supplierId, quantity, unitPrice: Math.round(unitPrice * 100) / 100 };
    });
    if (new Set(lines.map((l) => l.productId)).size !== lines.length) throw new ApiError(400, "Un produit apparaît deux fois");

    const created = await prisma.$transaction(async (tx) => {
      const location = await tx.location.findUnique({ where: { id: locationId } });
      if (!location || !location.isActive) throw new ApiError(400, "Emplacement introuvable ou désactivé");
      const supplierIds = [...new Set(lines.map((l) => l.supplierId))];
      const suppliers = await tx.supplier.findMany({ where: { id: { in: supplierIds } } });
      if (suppliers.length !== supplierIds.length) throw new ApiError(400, "Fournisseur introuvable");
      const products = await tx.product.count({ where: { id: { in: lines.map((l) => l.productId) } } });
      if (products !== lines.length) throw new ApiError(400, "Produit introuvable");

      const orders = [];
      for (const supplier of suppliers) {
        const items = lines.filter((l) => l.supplierId === supplier.id);
        const order = await tx.purchaseOrder.create({
          data: {
            supplierId: supplier.id,
            locationId,
            createdById: user.sub,
            items: {
              create: items.map((l) => ({ productId: l.productId, quantityOrdered: l.quantity, unitPrice: l.unitPrice })),
            },
          },
        });
        orders.push({
          id: order.id,
          supplierName: supplier.name,
          itemCount: items.length,
          total: items.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0),
        });
      }
      return orders;
    });

    return NextResponse.json({ orders: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { loadInventoryDetail } from "@/lib/inventory";
import { parseExpiryDate } from "@/lib/stock-batches";

// GET /api/inventories/[id] — fiche d'inventaire avec le stock théorique actuel.
export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    return NextResponse.json(await loadInventoryDetail(prisma, params.id));
  } catch (error) {
    return handleApiError(error);
  }
}

// PATCH /api/inventories/[id] { note?, lines?: [{ productId, countedQuantity, expiryDate? }] }
// Enregistre les comptages (countedQuantity null = pas compté). Inventaire en cours seulement.
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const inventory = await prisma.inventory.findUnique({ where: { id: params.id }, select: { status: true } });
    if (!inventory) throw new ApiError(404, "Inventaire introuvable");
    if (inventory.status !== "DRAFT") throw new ApiError(409, "Cet inventaire n'est plus modifiable");

    const lines: unknown = body.lines ?? [];
    if (!Array.isArray(lines) || lines.length > 5000) throw new ApiError(400, "Lignes invalides");
    const updates = lines.map((raw) => {
      const l = raw as { productId?: unknown; countedQuantity?: unknown; expiryDate?: unknown };
      if (typeof l.productId !== "string") throw new ApiError(400, "Produit manquant");
      const counted = l.countedQuantity === null || l.countedQuantity === "" || l.countedQuantity === undefined ? null : Number(l.countedQuantity);
      if (counted !== null && (!Number.isInteger(counted) || counted < 0 || counted > 1_000_000)) {
        throw new ApiError(400, "La quantité comptée doit être un entier positif ou nul");
      }
      return { productId: l.productId, countedQuantity: counted, expiryDate: parseExpiryDate(l.expiryDate) };
    });

    await prisma.$transaction(async (tx) => {
      if (typeof body.note === "string" || body.note === null) {
        await tx.inventory.update({ where: { id: params.id }, data: { note: body.note ? String(body.note).trim().slice(0, 500) : null } });
      }
      for (const u of updates) {
        const res = await tx.inventoryLine.updateMany({
          where: { inventoryId: params.id, productId: u.productId },
          data: { countedQuantity: u.countedQuantity, expiryDate: u.expiryDate },
        });
        if (res.count === 0) throw new ApiError(400, "Produit absent de cet inventaire");
      }
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

// DELETE /api/inventories/[id] — annule un inventaire en cours (le stock n'a pas bougé).
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const res = await prisma.inventory.updateMany({
      where: { id: params.id, status: "DRAFT" },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    if (res.count === 0) throw new ApiError(409, "Seul un inventaire en cours peut être annulé");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

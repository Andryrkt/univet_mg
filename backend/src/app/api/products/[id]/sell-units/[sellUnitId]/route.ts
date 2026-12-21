import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { parseBarcode, assertBarcodeFree } from "@/lib/barcode";

export async function PATCH(request: Request, { params }: { params: { id: string; sellUnitId: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const barcode = parseBarcode(body.barcode);
    const existing = await prisma.productSellUnit.findUnique({ where: { id: params.sellUnitId } });
    if (!existing || existing.productId !== params.id) throw new ApiError(404, "Unité de vente introuvable");

    // Seul le code-barres peut être envoyé ; sinon conversion et prix sont requis.
    const pricing = body.conversionFactor !== undefined || body.sellingPrice !== undefined;
    const conversionFactor = Number(body.conversionFactor);
    if (pricing && (!Number.isInteger(conversionFactor) || conversionFactor <= 0 || body.sellingPrice == null)) {
      return NextResponse.json({ error: "conversionFactor (entier > 0) et sellingPrice sont requis" }, { status: 400 });
    }
    if (!pricing && barcode === undefined) {
      return NextResponse.json({ error: "Rien à modifier" }, { status: 400 });
    }
    if (barcode) await assertBarcodeFree(prisma, barcode, { sellUnitId: params.sellUnitId });

    const sellUnit = await prisma.productSellUnit.update({
      where: { id: params.sellUnitId },
      data: { ...(pricing ? { conversionFactor, sellingPrice: body.sellingPrice } : {}), barcode },
      include: { unit: true },
    });
    return NextResponse.json(sellUnit);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string; sellUnitId: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    await prisma.productSellUnit.delete({ where: { id: params.sellUnitId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

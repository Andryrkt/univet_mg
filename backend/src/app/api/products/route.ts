import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBarcode, assertBarcodeFree } from "@/lib/barcode";
import { requireUser, requireRole, handleApiError } from "@/lib/api-helpers";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const products = await prisma.product.findMany({
      include: {
        category: true,
        unit: true,
        sellUnits: { include: { unit: true } },
        stocks: { include: { location: true } },
        batches: { where: { quantityRemaining: { gt: 0 } }, include: { location: true }, orderBy: { expiryDate: "asc" } },
      },
      orderBy: { name: "asc" },
    });
    // Le prix d'achat (coût) est une information sensible réservée à Admin/Modérateur.
    const response = user.role === "SELLER" ? products.map(({ purchasePrice, ...rest }) => rest) : products;
    return NextResponse.json(response);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();

    if (!body.name || !body.categoryId || !body.unitId || body.purchasePrice == null || body.sellingPrice == null) {
      return NextResponse.json(
        { error: "name, categoryId, unitId, purchasePrice et sellingPrice sont requis" },
        { status: 400 }
      );
    }

    const barcode = parseBarcode(body.barcode) ?? null;
    if (barcode) await assertBarcodeFree(prisma, barcode, {});

    const product = await prisma.product.create({
      data: {
        name: body.name,
        sku: body.sku ?? null,
        barcode,
        categoryId: body.categoryId,
        unitId: body.unitId,
        purchasePrice: body.purchasePrice,
        sellingPrice: body.sellingPrice,
        alertThreshold: body.alertThreshold ?? 0,
        expiryRequired: body.expiryRequired === true,
      },
      include: {
        category: true,
        unit: true,
        sellUnits: { include: { unit: true } },
        stocks: { include: { location: true } },
        batches: { where: { quantityRemaining: { gt: 0 } }, include: { location: true }, orderBy: { expiryDate: "asc" } },
      },
    });
    return NextResponse.json(product, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

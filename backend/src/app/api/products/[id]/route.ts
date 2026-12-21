import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser, handleApiError, ApiError } from "@/lib/api-helpers";
import { parseBarcode, assertBarcodeFree } from "@/lib/barcode";
import { DAY_MS, parseTzOffset, startOfLocalDay } from "@/lib/local-day";
import { loadActivePromotionItems, promotionDayKey } from "@/lib/sale-pricing";

const productInclude = {
  category: true,
  unit: true,
  sellUnits: { include: { unit: true } },
  stocks: { include: { location: true } },
  batches: { where: { quantityRemaining: { gt: 0 } }, include: { location: true }, orderBy: { expiryDate: "asc" as const } },
};

// Ventes non annulées du produit depuis `since` : quantité en unité de stock
// (retours déduits) et chiffre d'affaires des lignes (remises de ligne
// comprises, remise globale de la vente non répartie, comme « Produits les plus vendus »).
async function salesSince(productId: string, since: Date) {
  const agg = await prisma.saleItem.aggregate({
    where: { productId, sale: { cancelledAt: null, createdAt: { gte: since } } },
    _sum: { baseQuantity: true, subtotal: true },
    _count: { saleId: true },
  });
  return {
    quantity: agg._sum.baseQuantity ?? 0,
    revenue: Number(String(agg._sum.subtotal ?? 0)),
    lines: agg._count.saleId,
  };
}

// GET /api/products/[id]?tzOffset= — fiche produit (tous les rôles ; prix
// d'achat, achats fournisseurs et mouvements réservés à Admin/Modérateur).
export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(request);
    const isManager = user.role !== "SELLER";
    const { searchParams } = new URL(request.url);
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));

    const product = await prisma.product.findUnique({ where: { id: params.id }, include: productInclude });
    if (!product) throw new ApiError(404, "Produit introuvable");

    const dayStart = startOfLocalDay(tzOffset);
    const [last30, last90, lastSale, promotions, purchases, movements] = await Promise.all([
      salesSince(product.id, new Date(dayStart.getTime() - 29 * DAY_MS)),
      salesSince(product.id, new Date(dayStart.getTime() - 89 * DAY_MS)),
      prisma.saleItem.findFirst({
        where: { productId: product.id, sale: { cancelledAt: null } },
        orderBy: { sale: { createdAt: "desc" } },
        select: { sale: { select: { id: true, createdAt: true } } },
      }),
      loadActivePromotionItems(prisma, null, tzOffset),
      isManager
        ? prisma.purchaseOrderItem.findMany({
            where: { productId: product.id },
            orderBy: { purchaseOrder: { orderDate: "desc" } },
            take: 10,
            include: {
              purchaseOrder: {
                select: { id: true, orderDate: true, receivedAt: true, status: true, supplier: { select: { id: true, name: true } }, location: { select: { name: true } } },
              },
            },
          })
        : Promise.resolve([]),
      isManager
        ? prisma.stockMovement.findMany({
            where: { productId: product.id },
            orderBy: { createdAt: "desc" },
            take: 20,
            include: {
              location: { select: { name: true } },
              productBatch: { select: { expiryDate: true } },
              createdBy: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const { purchasePrice, ...rest } = product;
    return NextResponse.json({
      product: isManager ? product : rest,
      sales: { last30, last90, lastSaleAt: lastSale?.sale.createdAt ?? null, lastSaleId: lastSale?.sale.id ?? null },
      promotions: promotions
        .filter((p) => p.productId === product.id)
        .map((p) => ({
          productId: p.productId,
          sellUnitId: p.sellUnitId,
          percent: p.percent === null ? null : Number(String(p.percent)),
          price: p.price === null ? null : Number(String(p.price)),
          promotionName: p.promotionName,
          promotionId: p.promotionId,
          locationId: p.locationId,
          locationName: p.locationName,
          endsAt: promotionDayKey(p.endsAt),
        })),
      purchases: purchases.map((i) => ({
        id: i.id,
        purchaseOrderId: i.purchaseOrder.id,
        orderDate: i.purchaseOrder.orderDate,
        receivedAt: i.purchaseOrder.receivedAt,
        status: i.purchaseOrder.status,
        supplier: i.purchaseOrder.supplier,
        locationName: i.purchaseOrder.location.name,
        quantityOrdered: i.quantityOrdered,
        quantityReceived: i.quantityReceived,
        unitPrice: Number(String(i.unitPrice)),
      })),
      movements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        quantity: m.quantity,
        createdAt: m.createdAt,
        locationName: m.location.name,
        expiryDate: m.productBatch?.expiryDate ?? null,
        note: m.note,
        createdBy: m.createdBy.name,
        referenceType: m.referenceType,
        referenceId: m.referenceId,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const barcode = parseBarcode(body.barcode);
    if (barcode) await assertBarcodeFree(prisma, barcode, { productId: params.id });

    const product = await prisma.product.update({
      where: { id: params.id },
      data: {
        name: body.name,
        sku: body.sku ?? null,
        barcode,
        categoryId: body.categoryId,
        unitId: body.unitId,
        purchasePrice: body.purchasePrice,
        sellingPrice: body.sellingPrice,
        alertThreshold: body.alertThreshold,
        expiryRequired: typeof body.expiryRequired === "boolean" ? body.expiryRequired : undefined,
        isActive: body.isActive,
      },
      include: productInclude,
    });
    return NextResponse.json(product);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    await prisma.product.update({ where: { id: params.id }, data: { isActive: false } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { Prisma, type PaymentMethod, type SaleDiscountSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { saleDetailInclude } from "@/lib/sale-include";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { consumeBatchesFefo, getExpiredQuantity } from "@/lib/stock-batches";
import { requireOpenCashSession } from "@/lib/open-cash-session";
import { WALK_IN_CLIENT_ID } from "@/lib/walk-in-client";
import { buildSalesWhere } from "@/lib/sales-filters";
import { resolveSaleAnimal } from "@/lib/sale-animal";
import { parseSalePayments } from "@/lib/sale-payments";
import { loadPricingContext, parseManualPercent, priceLine } from "@/lib/sale-pricing";
import { parseTzOffset } from "@/lib/local-day";
import { parsePagination, paginatedResponse } from "@/lib/pagination";

export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams);
    const where = buildSalesWhere(searchParams);

    const include = saleDetailInclude;

    if (pagination) {
      // Totaux de toute la sélection (pas seulement la page affichée). Les
      // ventes annulées sont comptées à part et exclues des montants.
      const [items, total, sums, cancelledCount] = await Promise.all([
        prisma.sale.findMany({ where, include, orderBy: { createdAt: "desc" }, skip: pagination.skip, take: pagination.take }),
        prisma.sale.count({ where }),
        prisma.sale.aggregate({
          where: { AND: [where, { cancelledAt: null }] },
          _count: true,
          _sum: { totalAmount: true, amountPaid: true },
        }),
        prisma.sale.count({ where: { AND: [where, { cancelledAt: { not: null } }] } }),
      ]);
      const totalAmount = Number(String(sums._sum.totalAmount ?? 0));
      const amountPaid = Number(String(sums._sum.amountPaid ?? 0));
      return NextResponse.json({
        ...paginatedResponse(items, total, pagination),
        totals: {
          salesCount: sums._count,
          totalAmount,
          amountPaid,
          due: Math.max(0, totalAmount - amountPaid),
          cancelledCount,
        },
      });
    }

    const sales = await prisma.sale.findMany({ where, include, orderBy: { createdAt: "desc" } });
    return NextResponse.json(sales);
  } catch (error) {
    return handleApiError(error);
  }
}

// discountPercent : remise manuelle sur la ligne (plafonnée pour un vendeur).
type SaleItemInput = { productId: string; quantity: number; sellUnitId?: string; discountPercent?: number };

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const body = await request.json();
    const items = body.items as SaleItemInput[] | undefined;

    if (!body.clientId || !body.locationId || !items?.length) {
      return NextResponse.json({ error: "clientId, locationId et items sont requis" }, { status: 400 });
    }

    for (const item of items) {
      if (!item.productId || !item.quantity || item.quantity <= 0) {
        return NextResponse.json({ error: "Chaque ligne nécessite productId et quantity > 0" }, { status: 400 });
      }
    }

    const sale = await prisma.$transaction(async (tx) => {
      await requireOpenCashSession(tx, body.locationId);
      const animalId = await resolveSaleAnimal(tx, body.clientId, body.animalId);

      let totalAmount = new Prisma.Decimal(0);
      const saleItemsData: {
        productId: string;
        quantity: number;
        unitLabel: string;
        listUnitPrice: Prisma.Decimal;
        unitPrice: Prisma.Decimal;
        subtotal: Prisma.Decimal;
        discountSource: SaleDiscountSource | null;
        discountLabel: string | null;
        baseQuantity: number;
      }[] = [];
      // Promotions du jour, fidélité du client, plafond de remise du vendeur.
      const pricing = await loadPricingContext(tx, {
        clientId: body.clientId,
        locationId: body.locationId,
        tzOffset: parseTzOffset(body.tzOffset === undefined || body.tzOffset === null ? null : String(body.tzOffset)),
        role: user.role,
      });
      const stockUpdates: { productId: string; baseQuantity: number }[] = [];

      for (const item of items) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
          include: { unit: true, sellUnits: { include: { unit: true } } },
        });
        if (!product || !product.isActive) {
          throw new ApiError(400, `Produit introuvable: ${item.productId}`);
        }

        let conversionFactor = 1;
        let listUnitPrice = product.sellingPrice;
        let unitLabel = product.unit.symbol ?? product.unit.name;

        if (item.sellUnitId) {
          const sellUnit = product.sellUnits.find((su) => su.id === item.sellUnitId);
          if (!sellUnit) {
            throw new ApiError(400, `Unité de vente invalide pour "${product.name}"`);
          }
          conversionFactor = sellUnit.conversionFactor;
          listUnitPrice = sellUnit.sellingPrice;
          unitLabel = sellUnit.unit.symbol ?? sellUnit.unit.name;
        }

        const baseQuantity = item.quantity * conversionFactor;
        const { unitPrice, discountSource, discountLabel } = priceLine(pricing, {
          productId: item.productId,
          sellUnitId: item.sellUnitId ?? null,
          listUnitPrice,
          manualPercent: parseManualPercent(pricing, item.discountPercent, `« ${product.name} »`),
        });

        const stock = await tx.productStock.findUnique({
          where: { productId_locationId: { productId: item.productId, locationId: body.locationId } },
        });
        // Les lots périmés restent en stock jusqu'à leur retrait mais ne sont pas vendables.
        const expiredQuantity = await getExpiredQuantity(tx, item.productId, body.locationId);
        const availableQuantity = Math.max((stock?.quantity ?? 0) - expiredQuantity, 0);
        if (availableQuantity < baseQuantity) {
          throw new ApiError(
            400,
            expiredQuantity > 0
              ? `Stock vendable insuffisant pour "${product.name}" (disponible: ${availableQuantity}, périmé non vendable: ${expiredQuantity})`
              : `Stock insuffisant pour "${product.name}" (disponible: ${availableQuantity})`
          );
        }

        const subtotal = unitPrice.mul(item.quantity);
        totalAmount = totalAmount.add(subtotal);
        saleItemsData.push({
          productId: item.productId,
          quantity: item.quantity,
          unitLabel,
          listUnitPrice,
          unitPrice,
          subtotal,
          discountSource,
          discountLabel,
          baseQuantity,
        });
        stockUpdates.push({ productId: item.productId, baseQuantity });
      }

      // Remise en Ar sur l'ensemble de la vente (geste commercial…), au plus
      // la somme des lignes.
      const itemsTotal = totalAmount;
      const rawDiscount = body.discountAmount === undefined || body.discountAmount === null || body.discountAmount === "" ? 0 : Number(body.discountAmount);
      if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
        throw new ApiError(400, "La remise doit être un montant positif ou nul");
      }
      const discountAmount = new Prisma.Decimal(rawDiscount).toDecimalPlaces(2);
      if (discountAmount.greaterThan(itemsTotal)) {
        throw new ApiError(400, `La remise ne peut pas dépasser le montant des produits (${itemsTotal.toString()} Ar)`);
      }
      if (user.role === "SELLER" && discountAmount.greaterThan(itemsTotal.mul(pricing.sellerMaxDiscountPercent).div(100).toDecimalPlaces(0))) {
        throw new ApiError(403, `Un vendeur peut accorder au plus ${pricing.sellerMaxDiscountPercent} % de remise sur la vente`);
      }
      const discountReason =
        discountAmount.greaterThan(0) && typeof body.discountReason === "string" && body.discountReason.trim() ? body.discountReason.trim() : null;
      totalAmount = itemsTotal.sub(discountAmount);

      // Paiement : soit un seul mode (amountPaid + method + cashReceived), soit
      // un paiement mixte « payments » : une part en espèces et une part par un
      // autre moyen (Mvola, carte…), au plus une de chaque.
      const paymentsData = parseSalePayments(body);
      const amountPaid: Prisma.Decimal = paymentsData
        ? paymentsData.reduce((sum, p) => sum.add(p.amount), new Prisma.Decimal(0))
        : body.amountPaid === undefined || body.amountPaid === null
          ? totalAmount
          : new Prisma.Decimal(body.amountPaid);
      if (amountPaid.lessThan(0) || amountPaid.greaterThan(totalAmount)) {
        throw new ApiError(400, "Le montant payé doit être compris entre 0 et le total de la vente");
      }
      if (body.clientId === WALK_IN_CLIENT_ID && amountPaid.lessThan(totalAmount)) {
        throw new ApiError(400, "Une vente à crédit ou partiellement payée doit être rattachée à un vrai client, pas au « Client de passage »");
      }
      const paymentStatus = amountPaid.greaterThanOrEqualTo(totalAmount)
        ? "PAID"
        : amountPaid.greaterThan(0)
          ? "PARTIAL"
          : "UNPAID";

      const method: PaymentMethod = body.method === "OTHER" ? "OTHER" : "CASH";

      let cashReceived: Prisma.Decimal | undefined;
      if (!paymentsData && method === "CASH" && body.cashReceived !== undefined && body.cashReceived !== null) {
        cashReceived = new Prisma.Decimal(body.cashReceived);
        if (cashReceived.lessThan(amountPaid)) {
          throw new ApiError(400, "Le montant reçu ne peut pas être inférieur au montant payé");
        }
      }
      const paymentsToCreate = paymentsData
        ? paymentsData.map((p) => ({ ...p, createdById: user.sub }))
        : amountPaid.greaterThan(0)
          ? [{ amount: amountPaid, method, cashReceived, createdById: user.sub }]
          : [];

      const createdSale = await tx.sale.create({
        data: {
          clientId: body.clientId,
          sellerId: user.sub,
          locationId: body.locationId,
          animalId,
          totalAmount,
          discountAmount,
          discountReason,
          amountPaid,
          paymentStatus,
          items: { create: saleItemsData },
          payments: paymentsToCreate.length > 0 ? { create: paymentsToCreate } : undefined,
        },
        include: saleDetailInclude,
      });

      for (const update of stockUpdates) {
        await tx.productStock.update({
          where: { productId_locationId: { productId: update.productId, locationId: body.locationId } },
          data: { quantity: { decrement: update.baseQuantity } },
        });

        const consumed = await consumeBatchesFefo(tx, {
          productId: update.productId,
          locationId: body.locationId,
          quantity: update.baseQuantity,
          excludeExpired: true,
        });
        for (const c of consumed) {
          await tx.stockMovement.create({
            data: {
              productId: update.productId,
              locationId: body.locationId,
              type: "SALE",
              quantity: -c.quantity,
              referenceType: "Sale",
              referenceId: createdSale.id,
              productBatchId: c.productBatchId,
              createdById: user.sub,
            },
          });
        }
      }

      return createdSale;
    }, { timeout: 15000 });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { consumeBatchesFefo, getExpiredQuantity } from "@/lib/stock-batches";
import { requireOpenCashSession } from "@/lib/open-cash-session";
import { WALK_IN_CLIENT_ID } from "@/lib/walk-in-client";
import { DAY_MS, parseTzOffset } from "@/lib/local-day";
import { parsePagination, paginatedResponse } from "@/lib/pagination";

export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim();
    const from = searchParams.get("from")?.trim();
    const to = searchParams.get("to")?.trim();
    const status = searchParams.get("status")?.trim();
    const locationId = searchParams.get("locationId")?.trim();
    const sellerId = searchParams.get("sellerId")?.trim();
    // Dates « AAAA-MM-JJ » interprétées dans le fuseau du navigateur (tzOffset
    // = Date.getTimezoneOffset(), en minutes) : sans lui, minuit UTC.
    const offsetMs = parseTzOffset(searchParams.get("tzOffset")) * 60 * 1000;
    const localMidnight = (day: string) => new Date(new Date(`${day}T00:00:00.000Z`).getTime() + offsetMs);
    const pagination = parsePagination(searchParams);

    // Statut : payée / partielle / impayée / avec reste dû (partielle ou
    // impayée) parmi les ventes non annulées, ou annulée.
    const statusWhere: Prisma.SaleWhereInput =
      status === "PAID" || status === "PARTIAL" || status === "UNPAID"
        ? { cancelledAt: null, paymentStatus: status }
        : status === "DUE"
          ? { cancelledAt: null, paymentStatus: { in: ["PARTIAL", "UNPAID"] } }
          : status === "CANCELLED"
            ? { cancelledAt: { not: null } }
            : {};

    const where: Prisma.SaleWhereInput = {
      ...statusWhere,
      ...(locationId ? { locationId } : {}),
      ...(sellerId ? { sellerId } : {}),
      ...(search
        ? {
            OR: [
              { client: { name: { contains: search, mode: "insensitive" } } },
              { location: { name: { contains: search, mode: "insensitive" } } },
              { seller: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: localMidnight(from) } : {}),
              ...(to ? { lt: new Date(localMidnight(to).getTime() + DAY_MS) } : {}),
            },
          }
        : {}),
    };

    const include = {
      client: true,
      seller: { select: { id: true, name: true } },
      location: true,
      items: { include: { product: true } },
      payments: { include: { createdBy: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" as const } },
      cancelledBy: { select: { id: true, name: true } },
    };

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

type SaleItemInput = { productId: string; quantity: number; sellUnitId?: string };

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

      let totalAmount = new Prisma.Decimal(0);
      const saleItemsData: {
        productId: string;
        quantity: number;
        unitLabel: string;
        unitPrice: Prisma.Decimal;
        subtotal: Prisma.Decimal;
      }[] = [];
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
        let unitPrice = product.sellingPrice;
        let unitLabel = product.unit.symbol ?? product.unit.name;

        if (item.sellUnitId) {
          const sellUnit = product.sellUnits.find((su) => su.id === item.sellUnitId);
          if (!sellUnit) {
            throw new ApiError(400, `Unité de vente invalide pour "${product.name}"`);
          }
          conversionFactor = sellUnit.conversionFactor;
          unitPrice = sellUnit.sellingPrice;
          unitLabel = sellUnit.unit.symbol ?? sellUnit.unit.name;
        }

        const baseQuantity = item.quantity * conversionFactor;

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
          unitPrice,
          subtotal,
        });
        stockUpdates.push({ productId: item.productId, baseQuantity });
      }

      const amountPaid: Prisma.Decimal =
        body.amountPaid === undefined || body.amountPaid === null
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

      const method = body.method === "OTHER" ? "OTHER" : "CASH";

      let cashReceived: Prisma.Decimal | undefined;
      if (method === "CASH" && body.cashReceived !== undefined && body.cashReceived !== null) {
        cashReceived = new Prisma.Decimal(body.cashReceived);
        if (cashReceived.lessThan(amountPaid)) {
          throw new ApiError(400, "Le montant reçu ne peut pas être inférieur au montant payé");
        }
      }

      const createdSale = await tx.sale.create({
        data: {
          clientId: body.clientId,
          sellerId: user.sub,
          locationId: body.locationId,
          totalAmount,
          amountPaid,
          paymentStatus,
          items: { create: saleItemsData },
          payments: amountPaid.greaterThan(0)
            ? { create: [{ amount: amountPaid, method, cashReceived, createdById: user.sub }] }
            : undefined,
        },
        include: {
          client: true,
          seller: { select: { id: true, name: true } },
          location: true,
          items: { include: { product: true } },
          payments: { include: { createdBy: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
          cancelledBy: { select: { id: true, name: true } },
        },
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

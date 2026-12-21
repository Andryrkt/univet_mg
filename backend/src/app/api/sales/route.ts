import { NextResponse } from "next/server";
import { Prisma, type PaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { saleDetailInclude } from "@/lib/sale-include";
import { requireRole, ApiError, handleApiError } from "@/lib/api-helpers";
import { requireOpenCashSession } from "@/lib/open-cash-session";
import { WALK_IN_CLIENT_ID } from "@/lib/walk-in-client";
import { buildSalesWhere } from "@/lib/sales-filters";
import { resolveSaleAnimal } from "@/lib/sale-animal";
import { parseSalePayments } from "@/lib/sale-payments";
import { loadPricingContext } from "@/lib/sale-pricing";
import { createCareRecordsForSale } from "@/lib/care-records";
import { applySaleStock, buildSaleLines, validateSaleLines, type SaleLineInput } from "@/lib/sale-lines";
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

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const body = await request.json();
    const items = body.items as SaleLineInput[] | undefined;

    if (!body.clientId || !body.locationId) {
      return NextResponse.json({ error: "clientId et locationId sont requis" }, { status: 400 });
    }
    const invalid = validateSaleLines(items);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

    const sale = await prisma.$transaction(async (tx) => {
      await requireOpenCashSession(tx, body.locationId);
      const animalId = await resolveSaleAnimal(tx, body.clientId, body.animalId);

      // Promotions du jour, fidélité du client, plafond de remise du vendeur.
      const pricing = await loadPricingContext(tx, {
        clientId: body.clientId,
        locationId: body.locationId,
        tzOffset: parseTzOffset(body.tzOffset === undefined || body.tzOffset === null ? null : String(body.tzOffset)),
        role: user.role,
      });
      const { lines: saleItemsData, stockUpdates, total: linesTotal } = await buildSaleLines(tx, items as SaleLineInput[], {
        locationId: body.locationId,
        pricing,
      });
      let totalAmount = linesTotal;

      // Remise en Ar sur l'ensemble de la vente (geste commercial…), au plus
      // la somme des lignes.
      const itemsTotal = totalAmount;
      const rawDiscount = body.discountAmount === undefined || body.discountAmount === null || body.discountAmount === "" ? 0 : Number(body.discountAmount);
      if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
        throw new ApiError(400, "La remise doit être un montant positif ou nul");
      }
      const discountAmount = new Prisma.Decimal(rawDiscount).toDecimalPlaces(2);
      if (discountAmount.greaterThan(itemsTotal)) {
        throw new ApiError(400, `La remise ne peut pas dépasser le montant de la vente (${itemsTotal.toString()} Ar)`);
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

      await applySaleStock(tx, stockUpdates, { saleId: createdSale.id, locationId: body.locationId, userId: user.sub });
      // Soins vendus pour l'animal choisi : ajoutés à son historique de soins.
      await createCareRecordsForSale(tx, createdSale.id, user.sub);

      return createdSale;
    }, { timeout: 15000 });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

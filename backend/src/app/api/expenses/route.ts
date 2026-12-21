import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { requireOpenCashSession } from "@/lib/open-cash-session";
import { availableCash } from "@/lib/cash-session-totals";
import { buildExpensesWhere } from "@/lib/expenses-filters";
import { parsePagination, paginatedResponse } from "@/lib/pagination";

export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams);
    const where = buildExpensesWhere(searchParams);

    const include = {
      category: true,
      location: true,
      createdBy: { select: { id: true, name: true } },
      cancelledBy: { select: { id: true, name: true } },
      supplier: { select: { id: true, name: true } },
    };

    if (pagination) {
      // Totaux de toute la sélection (pas seulement la page affichée). Les
      // dépenses annulées sont comptées à part et exclues des montants.
      const [items, total, byMethod, cancelledCount] = await Promise.all([
        prisma.expense.findMany({ where, include, orderBy: { date: "desc" }, skip: pagination.skip, take: pagination.take }),
        prisma.expense.count({ where }),
        prisma.expense.groupBy({
          by: ["method"],
          where: { AND: [where, { cancelledAt: null }] },
          _count: true,
          _sum: { amount: true },
        }),
        prisma.expense.count({ where: { AND: [where, { cancelledAt: { not: null } }] } }),
      ]);
      const sumOf = (m: "CASH" | "OTHER") => Number(String(byMethod.find((g) => g.method === m)?._sum.amount ?? 0));
      const cash = sumOf("CASH");
      const other = sumOf("OTHER");
      return NextResponse.json({
        ...paginatedResponse(items, total, pagination),
        totals: {
          count: byMethod.reduce((n, g) => n + g._count, 0),
          amount: cash + other,
          cash,
          other,
          cancelledCount,
        },
      });
    }

    const expenses = await prisma.expense.findMany({ where, include, orderBy: { date: "desc" }, take: 200 });
    return NextResponse.json(expenses);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const body = await request.json();
    const amount = Number(body.amount);

    if (!body.categoryId || !body.locationId) {
      return NextResponse.json({ error: "categoryId et locationId sont requis" }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "amount doit être un montant positif" }, { status: 400 });
    }

    const method = body.method === "OTHER" ? "OTHER" : "CASH";
    const include = {
      category: true,
      location: true,
      supplier: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    };

    // Bénéficiaire : un fournisseur enregistré, sinon un nom libre.
    const supplierId = typeof body.supplierId === "string" && body.supplierId ? body.supplierId : null;
    if (supplierId && !(await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } }))) {
      throw new ApiError(400, "Fournisseur introuvable");
    }
    const payeeName = supplierId
      ? null
      : typeof body.payeeName === "string"
        ? body.payeeName.trim().replace(/\s+/g, " ").slice(0, 120) || null
        : null;
    const details = {
      note: body.note || null,
      receiptNumber: typeof body.receiptNumber === "string" ? body.receiptNumber.trim().slice(0, 100) || null : null,
      supplierId,
      payeeName,
    };

    // « Autre » (virement, Mvola…) : simple enregistrement comptable.
    if (method === "OTHER") {
      const expense = await prisma.expense.create({
        data: {
          date: body.date ? new Date(body.date) : undefined,
          amount,
          categoryId: body.categoryId,
          locationId: body.locationId,
          method,
          ...details,
          createdById: user.sub,
        },
        include,
      });
      return NextResponse.json(expense, { status: 201 });
    }

    // Espèces : l'argent sort du tiroir. La caisse de l'emplacement doit être
    // ouverte (comme pour une vente), la dépense y est rattachée et datée de
    // maintenant, et elle ne peut dépasser les espèces disponibles : sinon la
    // clôture montrerait un écart inexpliqué.
    const expense = await prisma.$transaction(async (tx) => {
      const session = await requireOpenCashSession(tx, body.locationId, "d'enregistrer une dépense en espèces");
      // Verrou sur la session : deux dépenses simultanées ne peuvent pas
      // puiser chacune dans les mêmes espèces, ni passer pendant la clôture.
      await tx.$queryRaw`SELECT "id" FROM "CashSession" WHERE "id" = ${session.id} FOR UPDATE`;
      const stillOpen = await tx.cashSession.findFirst({ where: { id: session.id, closedAt: null }, select: { id: true } });
      if (!stillOpen) throw new ApiError(409, "La caisse vient d'être clôturée : rouvrez-la avant d'enregistrer la dépense.");
      const available = await availableCash(tx, { ...session, locationId: body.locationId });
      if (available.lt(amount)) {
        const shown = Math.max(0, available.toNumber()).toLocaleString("fr-FR");
        throw new ApiError(
          400,
          `Espèces insuffisantes en caisse : ${shown} Ar disponibles. Réglez par un autre moyen ou vérifiez la caisse.`
        );
      }
      return tx.expense.create({
        data: {
          amount,
          categoryId: body.categoryId,
          locationId: body.locationId,
          method,
          cashSessionId: session.id,
          ...details,
          createdById: user.sub,
        },
        include,
      });
    });
    return NextResponse.json(expense, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

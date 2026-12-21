import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { withdrawFromCash } from "@/lib/expense-cash";
import { COUNTED_EXPENSE, needsApproval } from "@/lib/expense-status";
import { assertOccurrenceDue } from "@/lib/recurring-expenses";
import { parseTzOffset } from "@/lib/local-day";
import { CATEGORY_WITH_PARENT, assertActiveCategory } from "@/lib/expense-categories";
import { buildExpensesWhere } from "@/lib/expenses-filters";
import { GLOBAL_LOCATION, assertGlobalIsOther, parseExpenseLocation } from "@/lib/expense-location";
import { parsePagination, paginatedResponse } from "@/lib/pagination";

export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams);
    const where = buildExpensesWhere(searchParams);

    const include = {
      category: CATEGORY_WITH_PARENT,
      location: true,
      createdBy: { select: { id: true, name: true } },
      cancelledBy: { select: { id: true, name: true } },
      decidedBy: { select: { id: true, name: true } },
      supplier: { select: { id: true, name: true } },
      recurringExpense: { select: { id: true, name: true } },
    };

    if (pagination) {
      // Totaux de toute la sélection (pas seulement la page affichée). Les
      // dépenses annulées, à valider ou refusées sont comptées à part et
      // exclues des montants.
      // Filtre sur un emplacement : les dépenses globales de la même sélection
      // n'y sont pas, on en donne le montant à part.
      const locationFilter = searchParams.get("locationId")?.trim();
      const globalWhere =
        locationFilter && locationFilter !== GLOBAL_LOCATION
          ? buildExpensesWhere(new URLSearchParams([...Array.from(searchParams.entries()).filter(([k]) => k !== "locationId"), ["locationId", GLOBAL_LOCATION]]))
          : null;
      const [items, total, byMethod, cancelledCount, pending, globalOutside] = await Promise.all([
        prisma.expense.findMany({ where, include, orderBy: { date: "desc" }, skip: pagination.skip, take: pagination.take }),
        prisma.expense.count({ where }),
        prisma.expense.groupBy({
          by: ["method"],
          where: { AND: [where, COUNTED_EXPENSE] },
          _count: true,
          _sum: { amount: true },
        }),
        prisma.expense.count({ where: { AND: [where, { cancelledAt: { not: null } }] } }),
        prisma.expense.aggregate({
          where: { AND: [where, { cancelledAt: null, approvalStatus: "PENDING" }] },
          _count: true,
          _sum: { amount: true },
        }),
        globalWhere
          ? prisma.expense.aggregate({ where: { AND: [globalWhere, COUNTED_EXPENSE] }, _count: true, _sum: { amount: true } })
          : null,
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
          pendingCount: pending._count,
          pendingAmount: Number(String(pending._sum.amount ?? 0)),
          // dépenses globales non comptées dans un filtre par emplacement
          globalCount: globalOutside?._count ?? 0,
          globalAmount: Number(String(globalOutside?._sum.amount ?? 0)),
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

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "amount doit être un montant positif" }, { status: 400 });
    }

    await assertActiveCategory(body.categoryId);
    const method = body.method === "OTHER" ? "OTHER" : "CASH";
    // null : dépense globale (tous les emplacements), paiement « Autre » seulement.
    const locationId = await parseExpenseLocation(body.locationId);
    assertGlobalIsOther(locationId, method);
    const include = {
      category: CATEGORY_WITH_PARENT,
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

    const base = {
      amount,
      categoryId: body.categoryId,
      locationId,
      method,
      ...details,
      createdById: user.sub,
    } as const;

    const settings = await prisma.clinicSettings.findUnique({ where: { id: "singleton" }, select: { expenseApprovalThreshold: true } });
    const recurringExpenseId = typeof body.recurringExpenseId === "string" && body.recurringExpenseId ? body.recurringExpenseId : null;
    const tzOffset = parseTzOffset(body.tzOffset === undefined ? null : String(body.tzOffset));

    const expense = await prisma.$transaction(async (tx) => {
      // Dépense d'un modèle récurrent : ce mois doit être encore à enregistrer.
      let recurring: { recurringExpenseId?: string; recurringMonth?: string } = {};
      if (recurringExpenseId) {
        await assertOccurrenceDue(tx, recurringExpenseId, body.recurringMonth, tzOffset);
        recurring = { recurringExpenseId, recurringMonth: String(body.recurringMonth) };
      }

      // Vendeur au-delà du plafond des Paramètres : la dépense attend la
      // validation d'un Admin/Modérateur et ne compte pas d'ici là. En espèces,
      // rien ne sort encore de la caisse : la sortie se fait à la validation.
      if (needsApproval(user.role, amount, settings?.expenseApprovalThreshold)) {
        return tx.expense.create({
          data: {
            ...base,
            ...recurring,
            date: method === "OTHER" && body.date ? new Date(body.date) : undefined,
            approvalStatus: "PENDING",
          },
          include,
        });
      }

      // « Autre » (virement, Mvola…) : simple enregistrement comptable.
      if (method === "OTHER") {
        return tx.expense.create({ data: { ...base, ...recurring, date: body.date ? new Date(body.date) : undefined }, include });
      }

      // Espèces : l'argent sort du tiroir. La caisse de l'emplacement doit être
      // ouverte (comme pour une vente), la dépense y est rattachée et datée de
      // maintenant, et elle ne peut dépasser les espèces disponibles.
      const cashSessionId = await withdrawFromCash(tx, locationId as string, amount, "d'enregistrer une dépense en espèces");
      return tx.expense.create({ data: { ...base, ...recurring, cashSessionId }, include });
    });
    return NextResponse.json(expense, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

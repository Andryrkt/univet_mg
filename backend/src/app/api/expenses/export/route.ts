import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { buildExpensesWhere } from "@/lib/expenses-filters";
import { categoryLabel } from "@/lib/expense-categories";
import { csvAmount as amount, csvResponse, csvText as text } from "@/lib/csv";

// Au-delà, l'export est refusé : il faut réduire la période ou filtrer.
const MAX_ROWS = 10000;

const METHOD_LABELS = { CASH: "Espèces", OTHER: "Autre" } as const;
const APPROVAL_LABELS = { NOT_REQUIRED: "Sans objet", PENDING: "En attente", APPROVED: "Validée", REJECTED: "Refusée" } as const;

function localDateTime(date: Date, tzOffset: number): string {
  const d = new Date(date.getTime() - tzOffset * 60 * 1000).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`;
}

// GET /api/expenses/export : les dépenses (mêmes filtres que la liste, toutes
// pages) en CSV séparé par des points-virgules, UTF-8 avec BOM, au format de
// l'export des ventes. Les dépenses annulées, à valider ou refusées y
// figurent avec leur statut.
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const where = buildExpensesWhere(searchParams);
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));

    const count = await prisma.expense.count({ where });
    if (count > MAX_ROWS) {
      return NextResponse.json(
        { error: `Trop de dépenses à exporter (${count}, maximum ${MAX_ROWS}). Réduisez la période ou ajoutez un filtre.` },
        { status: 400 },
      );
    }

    const expenses = await prisma.expense.findMany({
      where,
      orderBy: { date: "desc" },
      include: {
        category: { select: { name: true, parent: { select: { name: true } } } },
        supplier: { select: { name: true } },
        location: { select: { name: true } },
        createdBy: { select: { name: true } },
        cancelledBy: { select: { name: true } },
        decidedBy: { select: { name: true } },
        recurringExpense: { select: { name: true } },
      },
    });

    const header = [
      "Date",
      "Catégorie",
      "Bénéficiaire",
      "Emplacement",
      "Mode de paiement",
      "Montant (Ar)",
      "Note",
      "Dépense récurrente",
      "N° de pièce",
      "Justificatif joint",
      "Saisie par",
      "Statut",
      "Validation",
      "Décision par",
      "Décision le",
      "Commentaire de décision",
      "Annulée le",
      "Annulée par",
      "Motif d'annulation",
    ];
    const lines = [header.map(text).join(";")];
    for (const e of expenses) {
      lines.push(
        [
          text(localDateTime(e.date, tzOffset)),
          text(categoryLabel(e.category)),
          text(e.supplier?.name ?? e.payeeName),
          text(e.location?.name ?? "Global (tous les emplacements)"),
          text(METHOD_LABELS[e.method]),
          amount(e.amount),
          text(e.note),
          text(e.recurringExpense ? `${e.recurringExpense.name} (${e.recurringMonth})` : ""),
          text(e.receiptNumber),
          text(e.receiptKey ? "Oui" : "Non"),
          text(e.createdBy.name),
          text(
            e.cancelledAt
              ? "Annulée"
              : e.approvalStatus === "PENDING"
                ? "À valider"
                : e.approvalStatus === "REJECTED"
                  ? "Refusée"
                  : "Active",
          ),
          text(APPROVAL_LABELS[e.approvalStatus]),
          text(e.decidedBy?.name),
          text(e.decidedAt ? localDateTime(e.decidedAt, tzOffset) : ""),
          text(e.decisionNote),
          text(e.cancelledAt ? localDateTime(e.cancelledAt, tzOffset) : ""),
          text(e.cancelledBy?.name),
          text(e.cancelReason),
        ].join(";"),
      );
    }

    const today = new Date(Date.now() - tzOffset * 60 * 1000).toISOString().slice(0, 10);
    return csvResponse(lines, `depenses-${today}.csv`);
  } catch (error) {
    return handleApiError(error);
  }
}

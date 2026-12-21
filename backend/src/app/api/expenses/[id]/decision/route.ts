import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { withdrawFromCash } from "@/lib/expense-cash";

// POST /api/expenses/[id]/decision { decision: "approve" | "reject", note }
// Admin/Modérateur : valide ou refuse une dépense en attente. Une dépense en
// espèces validée sort de la caisse à ce moment-là : la caisse de son
// emplacement doit être ouverte et contenir assez d'espèces ; la dépense est
// alors datée de la validation et rattachée à cette caisse. Un refus demande
// un motif ; la dépense refusée reste visible mais ne compte jamais.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const decision = body.decision === "approve" ? "approve" : body.decision === "reject" ? "reject" : null;
    if (!decision) throw new ApiError(400, "decision doit valoir « approve » ou « reject »");
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;
    if (decision === "reject" && !note) throw new ApiError(400, "Indiquez le motif du refus");

    const updated = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({ where: { id: params.id } });
      if (!expense) throw new ApiError(404, "Dépense introuvable");
      if (expense.cancelledAt) throw new ApiError(409, "Cette dépense a été annulée");
      if (expense.approvalStatus !== "PENDING") throw new ApiError(409, "Cette dépense n'est pas en attente de validation");

      const decided = { decidedAt: new Date(), decidedById: user.sub, decisionNote: note };
      let data;
      if (decision === "reject") {
        data = { ...decided, approvalStatus: "REJECTED" as const };
      } else if (expense.method === "CASH" && expense.locationId) {
        const cashSessionId = await withdrawFromCash(tx, expense.locationId, expense.amount, "de valider une dépense en espèces");
        data = { ...decided, approvalStatus: "APPROVED" as const, cashSessionId, date: decided.decidedAt };
      } else {
        data = { ...decided, approvalStatus: "APPROVED" as const };
      }

      // Une seule décision, même si deux responsables cliquent en même temps.
      const result = await tx.expense.updateMany({ where: { id: expense.id, approvalStatus: "PENDING", cancelledAt: null }, data });
      if (result.count === 0) throw new ApiError(409, "Cette dépense vient d'être traitée par quelqu'un d'autre");
      return tx.expense.findUnique({
        where: { id: expense.id },
        select: { id: true, approvalStatus: true, decidedAt: true, decisionNote: true, date: true, cashSessionId: true },
      });
    });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

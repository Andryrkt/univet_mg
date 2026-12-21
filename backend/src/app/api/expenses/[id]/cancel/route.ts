import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError, ApiError } from "@/lib/api-helpers";
import { localDayKey, parseTzOffset } from "@/lib/local-day";

// POST /api/expenses/[id]/cancel { reason, tzOffset } — annule une dépense
// saisie par erreur : elle reste dans la liste mais ne compte plus (caisse,
// tableau de bord). Admin/Modérateur : toujours. Vendeur : sa propre dépense,
// le jour même, et pour une dépense en espèces tant que sa caisse est ouverte.
// Une caisse déjà clôturée n'est pas recalculée (montants figés à la clôture).
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(request);
    const body = await request.json();
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (!reason) throw new ApiError(400, "Indiquez le motif de l'annulation");
    const tzOffset = parseTzOffset(body.tzOffset === undefined ? null : String(body.tzOffset));
    const isManager = user.role === "ADMIN" || user.role === "MODERATOR";

    const result = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({ where: { id: params.id } });
      if (!expense) throw new ApiError(404, "Dépense introuvable");
      if (expense.cancelledAt) throw new ApiError(409, "Cette dépense est déjà annulée");
      if (expense.approvalStatus === "REJECTED") throw new ApiError(409, "Cette dépense a été refusée : elle ne compte déjà pas");
      // Une dépense en attente n'est encore dans aucune caisse : son auteur
      // peut retirer sa demande à tout moment.
      const pending = expense.approvalStatus === "PENDING";

      // Caisse clôturée de la dépense (espèces seulement) : celle à laquelle
      // elle est rattachée, ou pour une ancienne dépense celle qui couvre sa date.
      const closedSession =
        expense.method !== "CASH" || pending || !expense.locationId
          ? null
          : expense.cashSessionId
            ? await tx.cashSession.findFirst({ where: { id: expense.cashSessionId, closedAt: { not: null } }, select: { id: true } })
            : await tx.cashSession.findFirst({
                where: {
                  locationId: expense.locationId,
                  openedAt: { lte: expense.date },
                  closedAt: { not: null, gte: expense.date },
                },
                select: { id: true },
              });

      if (!isManager) {
        if (expense.createdById !== user.sub) throw new ApiError(403, "Vous ne pouvez annuler que vos propres dépenses");
        if (!pending && localDayKey(expense.createdAt, tzOffset) !== localDayKey(new Date(), tzOffset)) {
          throw new ApiError(403, "Une dépense ne peut être annulée par son auteur que le jour même : demandez à un administrateur");
        }
        if (closedSession) {
          throw new ApiError(403, "La caisse de cette dépense est déjà clôturée : demandez à un administrateur");
        }
      }

      const updated = await tx.expense.updateMany({
        where: { id: expense.id, cancelledAt: null },
        data: { cancelledAt: new Date(), cancelledById: user.sub, cancelReason: reason },
      });
      if (updated.count === 0) throw new ApiError(409, "Cette dépense est déjà annulée");
      return { closedSession: closedSession !== null };
    });

    return NextResponse.json({ ok: true, closedSession: result.closedSession });
  } catch (error) {
    return handleApiError(error);
  }
}

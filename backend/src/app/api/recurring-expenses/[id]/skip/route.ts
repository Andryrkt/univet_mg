import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { assertOccurrenceDue } from "@/lib/recurring-expenses";

// POST /api/recurring-expenses/[id]/skip { month, tzOffset } — ignore ce mois
// (pas de loyer en août, salaire non versé…) : son rappel disparaît.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const tzOffset = parseTzOffset(body.tzOffset === undefined ? null : String(body.tzOffset));
    const updated = await prisma.$transaction(async (tx) => {
      const template = await assertOccurrenceDue(tx, params.id, body.month, tzOffset);
      return tx.recurringExpense.update({
        where: { id: template.id },
        data: { skippedMonths: { push: String(body.month) } },
        select: { id: true, skippedMonths: true },
      });
    });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { dueOccurrences } from "@/lib/recurring-expenses";
import { recurringInclude } from "@/lib/recurring-input";

// GET /api/recurring-expenses/due?tzOffset= — rappels : dépenses récurrentes
// à enregistrer (jour prévu atteint, mois pas encore saisi ni ignoré), pour
// tous les rôles, avec de quoi préremplir le formulaire de dépense.
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));
    const due = await dueOccurrences(prisma, new Date(), tzOffset);
    if (due.length === 0) return NextResponse.json([]);
    const templates = await prisma.recurringExpense.findMany({
      where: { id: { in: due.map((d) => d.recurringExpenseId) } },
      include: recurringInclude,
    });
    const byId = new Map(templates.map((t) => [t.id, t]));
    return NextResponse.json(
      due.map((d) => {
        const t = byId.get(d.recurringExpenseId)!;
        return {
          ...d,
          name: t.name,
          amount: t.amount,
          method: t.method,
          category: t.category,
          location: t.location,
          supplier: t.supplier,
          payeeName: t.payeeName,
          note: t.note,
        };
      }),
    );
  } catch (error) {
    return handleApiError(error);
  }
}

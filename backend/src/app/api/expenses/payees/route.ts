import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";

// GET /api/expenses/payees — choix du bénéficiaire d'une dépense : les
// fournisseurs (nom seulement, la liste complète des fournisseurs étant
// réservée aux Admins/Modérateurs) et les noms libres déjà utilisés, pour
// réutiliser la même orthographe (« JIRAMA » plutôt que « Jirama »).
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const [suppliers, used] = await Promise.all([
      prisma.supplier.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.expense.groupBy({
        by: ["payeeName"],
        where: { payeeName: { not: null } },
        _count: true,
      }),
    ]);
    // Un nom libre par orthographe en ignorant la casse : la plus utilisée.
    const byKey = new Map<string, { name: string; count: number }>();
    for (const u of used) {
      if (!u.payeeName) continue;
      const key = u.payeeName.toLocaleLowerCase("fr");
      const best = byKey.get(key);
      if (!best || u._count > best.count) byKey.set(key, { name: u.payeeName, count: u._count });
    }
    const names = Array.from(byKey.values())
      .map((n) => n.name)
      .sort((a, b) => a.localeCompare(b, "fr"));
    return NextResponse.json({ suppliers, names });
  } catch (error) {
    return handleApiError(error);
  }
}

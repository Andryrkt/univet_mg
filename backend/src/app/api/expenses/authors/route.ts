import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";

// GET /api/expenses/authors — utilisateurs ayant saisi au moins une dépense,
// pour le filtre « Auteur » de la liste des dépenses.
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const authors = await prisma.user.findMany({
      where: { expenses: { some: {} } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(authors);
  } catch (error) {
    return handleApiError(error);
  }
}

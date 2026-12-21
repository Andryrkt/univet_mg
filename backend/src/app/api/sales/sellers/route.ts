import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";

// Utilisateurs ayant déjà enregistré au moins une vente (filtre « Vendeur » de
// l'historique). La liste des utilisateurs est réservée à l'Admin, d'où cette
// route dédiée, limitée à l'identifiant et au nom.
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const sellers = await prisma.user.findMany({
      where: { sales: { some: {} } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(sellers);
  } catch (error) {
    return handleApiError(error);
  }
}

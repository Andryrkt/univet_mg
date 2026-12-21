import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError } from "@/lib/api-helpers";

// GET /api/care-records/practitioners — utilisateurs actifs (identifiant et
// nom), pour choisir qui a réalisé un soin. La liste complète des
// utilisateurs est réservée à l'Admin.
export async function GET(request: Request) {
  try {
    await requireUser(request);
    const users = await prisma.user.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
    return NextResponse.json(users);
  } catch (error) {
    return handleApiError(error);
  }
}

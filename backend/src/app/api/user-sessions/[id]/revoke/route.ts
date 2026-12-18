import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { endUserSession } from "@/lib/user-sessions";

// Déconnexion forcée d'une session par un admin : la requête suivante de cet
// appareil reçoit un 401 et l'utilisateur revient à l'écran de connexion.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const admin = await requireRole(request, ["ADMIN"]);
    if (params.id === admin.sid) {
      throw new ApiError(400, "Pour fermer votre propre session, utilisez « Déconnexion »");
    }
    const session = await prisma.userSession.findUnique({ where: { id: params.id }, select: { id: true } });
    if (!session) throw new ApiError(404, "Session introuvable");
    if (!(await endUserSession(params.id, admin.sub))) {
      throw new ApiError(409, "Cette session est déjà fermée");
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

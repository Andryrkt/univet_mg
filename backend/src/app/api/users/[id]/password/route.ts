import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { hashPassword, passwordError } from "@/lib/auth";
import { endAllUserSessions } from "@/lib/user-sessions";

// Réinitialisation par un admin (mot de passe oublié) : toutes les sessions
// du compte sont fermées, l'utilisateur se reconnecte avec le nouveau mot de passe.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const admin = await requireRole(request, ["ADMIN"]);
    if (params.id === admin.sub) {
      throw new ApiError(400, "Pour votre propre compte, utilisez « Mot de passe » en haut de l'écran");
    }
    const body = (await request.json().catch(() => ({}))) as { newPassword?: unknown };
    const invalid = passwordError(body.newPassword);
    if (invalid) throw new ApiError(400, invalid);

    const target = await prisma.user.findUnique({ where: { id: params.id }, select: { id: true } });
    if (!target) throw new ApiError(404, "Utilisateur introuvable");

    await prisma.user.update({
      where: { id: params.id },
      data: { passwordHash: await hashPassword(body.newPassword as string) },
    });
    const closedSessions = await endAllUserSessions(params.id, admin.sub);
    return NextResponse.json({ ok: true, closedSessions });
  } catch (error) {
    return handleApiError(error);
  }
}

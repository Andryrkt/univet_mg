import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError, ApiError } from "@/lib/api-helpers";
import { hashPassword, passwordError, verifyPassword } from "@/lib/auth";
import { endOtherUserSessions } from "@/lib/user-sessions";

// Changement de son propre mot de passe : l'ancien est exigé. Les autres
// appareils connectés sont déconnectés ; la session en cours reste ouverte.
export async function POST(request: Request) {
  try {
    const authUser = await requireUser(request);
    const body = (await request.json().catch(() => ({}))) as { currentPassword?: unknown; newPassword?: unknown };

    if (typeof body.currentPassword !== "string" || !body.currentPassword) {
      throw new ApiError(400, "Le mot de passe actuel est requis");
    }
    const invalid = passwordError(body.newPassword);
    if (invalid) throw new ApiError(400, invalid);
    const newPassword = body.newPassword as string;

    const user = await prisma.user.findUniqueOrThrow({ where: { id: authUser.sub }, select: { passwordHash: true } });
    if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
      throw new ApiError(400, "Le mot de passe actuel est incorrect");
    }
    if (await verifyPassword(newPassword, user.passwordHash)) {
      throw new ApiError(400, "Le nouveau mot de passe doit être différent de l'actuel");
    }

    await prisma.user.update({ where: { id: authUser.sub }, data: { passwordHash: await hashPassword(newPassword) } });
    const closedSessions = await endOtherUserSessions(authUser.sub, authUser.sid);
    return NextResponse.json({ ok: true, closedSessions });
  } catch (error) {
    return handleApiError(error);
  }
}

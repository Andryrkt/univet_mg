import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { onlineSince, ONLINE_WINDOW_MS } from "@/lib/user-sessions";

const userSelect = { id: true, name: true, email: true, role: true } as const;

export async function GET(request: Request) {
  try {
    const admin = await requireRole(request, ["ADMIN"]);
    const sessions = await prisma.userSession.findMany({
      where: { endedAt: null, lastSeenAt: { gte: onlineSince() } },
      include: { user: { select: userSelect } },
      orderBy: { lastSeenAt: "desc" },
    });
    return NextResponse.json({
      onlineWindowMinutes: ONLINE_WINDOW_MS / 60000,
      sessions: sessions.map((s) => ({ ...s, current: s.id === admin.sid })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

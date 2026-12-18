import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError } from "@/lib/api-helpers";
import { IDLE_TIMEOUT_MS } from "@/lib/user-sessions";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const dbUser = await prisma.user.findUnique({
      where: { id: user.sub },
      select: { onboardingCompletedAt: true, seenGuides: true },
    });
    return NextResponse.json({
      id: user.sub,
      email: user.email,
      name: user.name,
      role: user.role,
      onboardingCompletedAt: dbUser?.onboardingCompletedAt ?? null,
      seenGuides: dbUser?.seenGuides ?? [],
      idleTimeoutMinutes: IDLE_TIMEOUT_MS / 60000,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

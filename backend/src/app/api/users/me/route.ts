import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError, ApiError } from "@/lib/api-helpers";

const meSelect = { id: true, email: true, name: true, role: true, onboardingCompletedAt: true, seenGuides: true } as const;

// Progression de l'utilisateur dans les guides :
// - sans corps (ou { completeOnboarding: true }) : visite de bienvenue terminée
// - { seenGuide: "produits" } : guide de page vu, il ne se relancera plus tout seul
// - { resetGuides: true } : tous les guides de page se relanceront à la prochaine visite
export async function PATCH(request: Request) {
  try {
    const authUser = await requireUser(request);
    const body = (await request.json().catch(() => ({}))) as {
      completeOnboarding?: boolean;
      seenGuide?: unknown;
      resetGuides?: boolean;
    };

    let user;
    if (body.seenGuide !== undefined) {
      if (typeof body.seenGuide !== "string" || !/^[a-z0-9-]{1,50}$/.test(body.seenGuide)) {
        throw new ApiError(400, "Identifiant de guide invalide");
      }
      const current = await prisma.user.findUniqueOrThrow({ where: { id: authUser.sub }, select: { seenGuides: true } });
      user = current.seenGuides.includes(body.seenGuide)
        ? await prisma.user.findUniqueOrThrow({ where: { id: authUser.sub }, select: meSelect })
        : await prisma.user.update({
            where: { id: authUser.sub },
            data: { seenGuides: { push: body.seenGuide } },
            select: meSelect,
          });
    } else if (body.resetGuides) {
      user = await prisma.user.update({ where: { id: authUser.sub }, data: { seenGuides: [] }, select: meSelect });
    } else {
      user = await prisma.user.update({
        where: { id: authUser.sub },
        data: { onboardingCompletedAt: new Date() },
        select: meSelect,
      });
    }
    return NextResponse.json(user);
  } catch (error) {
    return handleApiError(error);
  }
}

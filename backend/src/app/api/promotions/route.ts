import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parsePromotionInput, promotionInclude } from "@/lib/promotion-input";

// GET /api/promotions — toutes les promotions (admin, modérateur).
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const promotions = await prisma.promotion.findMany({ include: promotionInclude, orderBy: [{ startsAt: "desc" }, { name: "asc" }] });
    return NextResponse.json(promotions);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json().catch(() => ({}));
    const promotion = await prisma.$transaction(async (tx) => {
      const input = await parsePromotionInput(tx, body);
      return tx.promotion.create({
        data: { ...input, createdById: user.sub, items: { create: input.items } },
        include: promotionInclude,
      });
    });
    return NextResponse.json(promotion, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

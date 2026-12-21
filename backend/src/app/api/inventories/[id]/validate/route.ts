import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { validateInventory } from "@/lib/inventory";

// POST /api/inventories/[id]/validate — applique les écarts au stock.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireRole(request, ["ADMIN", "MODERATOR"]);
    const summary = await prisma.$transaction((tx) => validateInventory(tx, params.id, user.sub), { timeout: 60000 });
    return NextResponse.json(summary);
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saleDetailInclude } from "@/lib/sale-include";
import { requireRole, handleApiError } from "@/lib/api-helpers";

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const sale = await prisma.sale.findUnique({
      where: { id: params.id },
      include: saleDetailInclude,
    });
    if (!sale) {
      return NextResponse.json({ error: "Vente introuvable" }, { status: 404 });
    }
    return NextResponse.json(sale);
  } catch (error) {
    return handleApiError(error);
  }
}

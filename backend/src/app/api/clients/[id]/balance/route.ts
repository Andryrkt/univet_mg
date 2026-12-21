import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError } from "@/lib/api-helpers";

// Créance d'un client : reste dû sur ses ventes non annulées pas entièrement
// payées (affiché au point de vente dès que le client est choisi).
export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireUser(request);
    const where = { clientId: params.id, cancelledAt: null, paymentStatus: { in: ["PARTIAL" as const, "UNPAID" as const] } };
    const [totals, oldest] = await Promise.all([
      prisma.sale.aggregate({ where, _count: true, _sum: { totalAmount: true, amountPaid: true } }),
      prisma.sale.findFirst({ where, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    ]);
    const total = Number(String(totals._sum.totalAmount ?? 0)) - Number(String(totals._sum.amountPaid ?? 0));
    return NextResponse.json({
      total,
      salesCount: totals._count,
      oldestSaleAt: oldest?.createdAt.toISOString() ?? null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

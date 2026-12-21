import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, requireRole, handleApiError } from "@/lib/api-helpers";
import { parseServiceInput } from "@/lib/service-input";

// GET /api/services[?stats=1] — catalogue des soins (tous les rôles : le
// point de vente les propose). stats=1 : nombre de fois vendu (ventes non
// annulées) et si le soin a déjà servi.
export async function GET(request: Request) {
  try {
    await requireUser(request);
    const { searchParams } = new URL(request.url);
    const services = await prisma.service.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }] });
    if (searchParams.get("stats") !== "1") return NextResponse.json(services);

    const [sold, used] = await Promise.all([
      prisma.saleItem.groupBy({
        by: ["serviceId"],
        where: { serviceId: { not: null }, sale: { cancelledAt: null } },
        _sum: { quantity: true, subtotal: true },
      }),
      prisma.saleItem.groupBy({ by: ["serviceId"], where: { serviceId: { not: null } }, _count: true }),
    ]);
    return NextResponse.json(
      services.map((s) => {
        const row = sold.find((g) => g.serviceId === s.id);
        return {
          ...s,
          stats: {
            soldQuantity: row?._sum.quantity ?? 0,
            revenue: Number(String(row?._sum.subtotal ?? 0)),
            lineCount: used.find((g) => g.serviceId === s.id)?._count ?? 0,
          },
        };
      }),
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const data = await parseServiceInput(await request.json().catch(() => ({})));
    const service = await prisma.service.create({
      data: {
        name: data.name as string,
        price: data.price as number,
        category: (data.category as string | null) ?? null,
        unitLabel: (data.unitLabel as string) ?? "acte",
        description: (data.description as string | null) ?? null,
      },
    });
    return NextResponse.json(service, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parsePagination, paginatedResponse } from "@/lib/pagination";

const userSelect = { id: true, name: true, email: true, role: true } as const;

// Historique des connexions, du plus récent au plus ancien. Filtre optionnel ?userId=
export async function GET(request: Request) {
  try {
    const admin = await requireRole(request, ["ADMIN"]);
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams) ?? { page: 1, pageSize: 20, skip: 0, take: 20 };
    const userId = searchParams.get("userId");
    const where = userId ? { userId } : {};

    const [items, total] = await Promise.all([
      prisma.userSession.findMany({
        where,
        include: { user: { select: userSelect }, endedBy: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.userSession.count({ where }),
    ]);
    return NextResponse.json(
      paginatedResponse(
        items.map((s) => ({ ...s, current: s.id === admin.sid })),
        total,
        pagination
      )
    );
  } catch (error) {
    return handleApiError(error);
  }
}

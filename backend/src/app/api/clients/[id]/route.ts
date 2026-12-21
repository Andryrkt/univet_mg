import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, requireRole, handleApiError } from "@/lib/api-helpers";
import { WALK_IN_CLIENT_ID, assertNotWalkInClient } from "@/lib/walk-in-client";

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireUser(request);
    const client = await prisma.client.findUnique({
      where: { id: params.id },
      include: {
        animals: true,
        // Le client de passage cumule toutes les ventes au comptoir : on n'en
        // renvoie que les plus récentes.
        sales: {
          include: { items: true, animal: { select: { id: true, name: true, species: true } } },
          orderBy: { createdAt: "desc" },
          ...(params.id === WALK_IN_CLIENT_ID ? { take: 50 } : {}),
        },
      },
    });
    if (!client) {
      return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
    }
    return NextResponse.json(client);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    assertNotWalkInClient(params.id, "le modifier");
    const body = await request.json();

    const client = await prisma.client.update({
      where: { id: params.id },
      data: {
        name: body.name,
        phone: body.phone,
        email: body.email ?? null,
        address: body.address ?? null,
      },
    });
    return NextResponse.json(client);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    assertNotWalkInClient(params.id, "le supprimer");
    await prisma.client.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser, handleApiError, ApiError } from "@/lib/api-helpers";
import { careRecordInclude } from "@/lib/care-records";

// GET /api/animals/:id — fiche de l'animal (tous les rôles) : son
// propriétaire, son historique de soins (plus récent d'abord) et les achats
// faits pour lui (produits et soins, ventes annulées signalées).
export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireUser(request);
    const animal = await prisma.animal.findUnique({
      where: { id: params.id },
      include: {
        client: { select: { id: true, name: true, phone: true } },
        careRecords: { include: careRecordInclude, orderBy: { date: "desc" } },
        sales: {
          select: {
            id: true,
            createdAt: true,
            totalAmount: true,
            cancelledAt: true,
            items: {
              select: {
                id: true,
                quantity: true,
                unitLabel: true,
                subtotal: true,
                product: { select: { name: true } },
                service: { select: { name: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!animal) throw new ApiError(404, "Animal introuvable");
    return NextResponse.json(animal);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();

    const animal = await prisma.animal.update({
      where: { id: params.id },
      data: {
        name: body.name,
        species: body.species,
        breed: body.breed ?? null,
        birthDate: body.birthDate ? new Date(body.birthDate) : null,
        notes: body.notes ?? null,
      },
    });
    return NextResponse.json(animal);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    await prisma.animal.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

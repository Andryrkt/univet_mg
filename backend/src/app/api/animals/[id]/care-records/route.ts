import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, handleApiError, ApiError } from "@/lib/api-helpers";
import { careRecordInclude, parseCareRecordInput } from "@/lib/care-records";

// POST /api/animals/:id/care-records — fiche saisie à la main (contrôle,
// pesée, soin fait sans vente…). Tous les rôles.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser(request);
    if (!(await prisma.animal.findUnique({ where: { id: params.id }, select: { id: true } }))) {
      throw new ApiError(404, "Animal introuvable");
    }
    const body = await request.json().catch(() => ({}));
    const data = await parseCareRecordInput(body, false);
    if (!data.serviceId && !data.title) throw new ApiError(400, "Choisissez un soin du catalogue ou indiquez un intitulé (ex. : Contrôle)");
    const record = await prisma.careRecord.create({
      data: {
        animalId: params.id,
        date: data.date as Date,
        serviceId: (data.serviceId as string | null) ?? null,
        title: (data.title as string | null) ?? null,
        // Par défaut, l'utilisateur qui saisit la fiche.
        performedById: body.performedById === undefined ? user.sub : (data.performedById as string | null),
        weightKg: data.weightKg as number | null,
        temperature: data.temperature as number | null,
        reason: data.reason as string | null,
        diagnosis: data.diagnosis as string | null,
        treatment: data.treatment as string | null,
        notes: data.notes as string | null,
        createdById: user.sub,
      },
      include: careRecordInclude,
    });
    return NextResponse.json(record, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

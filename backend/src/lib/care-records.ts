import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-helpers";

type Tx = Prisma.TransactionClient;

// Relations renvoyées avec une fiche de soin.
export const careRecordInclude = {
  service: { select: { id: true, name: true, category: true } },
  performedBy: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  saleItem: {
    select: { id: true, quantity: true, unitLabel: true, sale: { select: { id: true, cancelledAt: true } } },
  },
} satisfies Prisma.CareRecordInclude;

// Soins vendus pour un animal : une fiche par ligne de soin de la vente qui
// n'en a pas encore (vente créée ou lignes ajoutées après coup), datée de la
// vente, réalisée par défaut par le vendeur. Sans animal choisi, rien.
export async function createCareRecordsForSale(tx: Tx, saleId: string, userId: string): Promise<void> {
  const sale = await tx.sale.findUnique({
    where: { id: saleId },
    select: {
      animalId: true,
      items: { where: { serviceId: { not: null }, careRecord: null }, select: { id: true, serviceId: true } },
    },
  });
  if (!sale?.animalId || sale.items.length === 0) return;
  await tx.careRecord.createMany({
    data: sale.items.map((item) => ({
      animalId: sale.animalId as string,
      serviceId: item.serviceId,
      saleItemId: item.id,
      date: new Date(),
      performedById: userId,
      createdById: userId,
    })),
  });
}

// Vente annulée : ses fiches restées vides (aucune observation saisie) sont
// retirées ; une fiche complétée reste dans l'historique, marquée « vente annulée ».
export async function removeEmptyCareRecordsOfSale(tx: Tx, saleId: string): Promise<void> {
  await tx.careRecord.deleteMany({
    where: {
      saleItem: { saleId },
      weightKg: null,
      temperature: null,
      reason: null,
      diagnosis: null,
      treatment: null,
      notes: null,
    },
  });
}

// Champs d'une fiche envoyés par le formulaire. `partial` : modification
// (seuls les champs présents changent).
export async function parseCareRecordInput(body: Record<string, unknown>, partial: boolean) {
  const data: Prisma.CareRecordUncheckedUpdateInput = {};
  const has = (key: string) => body[key] !== undefined;
  const text = (key: string, max: number) => {
    const value = body[key];
    return typeof value === "string" ? value.trim().slice(0, max) || null : null;
  };
  const decimal = (key: string, label: string, min: number, max: number) => {
    const raw = body[key];
    if (raw === null || raw === "" || raw === undefined) return null;
    const value = Number(String(raw).replace(",", "."));
    if (!Number.isFinite(value) || value < min || value > max) throw new ApiError(400, `${label} invalide`);
    return value;
  };

  if (!partial || has("date")) {
    if (body.date === undefined || body.date === null || body.date === "") {
      if (!partial) data.date = new Date();
    } else {
      const date = new Date(String(body.date));
      if (Number.isNaN(date.getTime())) throw new ApiError(400, "Date invalide");
      if (date.getTime() > Date.now() + 60 * 60 * 1000) throw new ApiError(400, "La date du soin ne peut pas être dans le futur");
      data.date = date;
    }
  }
  if (!partial || has("serviceId")) {
    const serviceId = typeof body.serviceId === "string" && body.serviceId ? body.serviceId : null;
    if (serviceId && !(await prisma.service.findUnique({ where: { id: serviceId }, select: { id: true } }))) {
      throw new ApiError(400, "Soin introuvable");
    }
    data.serviceId = serviceId;
  }
  if (!partial || has("title")) data.title = text("title", 120);
  if (!partial || has("performedById")) {
    const performedById = typeof body.performedById === "string" && body.performedById ? body.performedById : null;
    if (performedById && !(await prisma.user.findUnique({ where: { id: performedById }, select: { id: true } }))) {
      throw new ApiError(400, "Intervenant introuvable");
    }
    data.performedById = performedById;
  }
  if (!partial || has("weightKg")) data.weightKg = decimal("weightKg", "Poids", 0.01, 9999);
  if (!partial || has("temperature")) data.temperature = decimal("temperature", "Température", 25, 45);
  if (!partial || has("reason")) data.reason = text("reason", 500);
  if (!partial || has("diagnosis")) data.diagnosis = text("diagnosis", 2000);
  if (!partial || has("treatment")) data.treatment = text("treatment", 2000);
  if (!partial || has("notes")) data.notes = text("notes", 2000);
  return data;
}

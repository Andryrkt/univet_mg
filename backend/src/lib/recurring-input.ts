import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-helpers";
import { isMonthKey } from "@/lib/expense-report";

// Champs d'un modèle de dépense récurrente envoyés par le formulaire.
// `partial` : modification (seuls les champs présents sont changés).
export async function parseRecurringInput(body: Record<string, unknown>, partial: boolean) {
  const data: Prisma.RecurringExpenseUncheckedUpdateInput = {};
  const has = (key: string) => body[key] !== undefined;

  if (!partial || has("name")) {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
    if (!name) throw new ApiError(400, "Indiquez un nom (ex. : Loyer du cabinet)");
    data.name = name;
  }
  if (!partial || has("categoryId")) {
    if (typeof body.categoryId !== "string" || !(await prisma.expenseCategory.findUnique({ where: { id: body.categoryId } }))) {
      throw new ApiError(400, "Catégorie introuvable");
    }
    data.categoryId = body.categoryId;
  }
  if (!partial || has("locationId")) {
    if (typeof body.locationId !== "string" || !(await prisma.location.findUnique({ where: { id: body.locationId } }))) {
      throw new ApiError(400, "Emplacement introuvable");
    }
    data.locationId = body.locationId;
  }
  if (!partial || has("amount")) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new ApiError(400, "Le montant doit être positif");
    data.amount = amount;
  }
  if (!partial || has("method")) data.method = body.method === "OTHER" ? "OTHER" : "CASH";
  if (!partial || has("dayOfMonth")) {
    const day = Number(body.dayOfMonth ?? 1);
    if (!Number.isInteger(day) || day < 1 || day > 28) throw new ApiError(400, "Le jour du mois doit être compris entre 1 et 28");
    data.dayOfMonth = day;
  }
  if (has("startMonth")) {
    if (typeof body.startMonth !== "string" || !isMonthKey(body.startMonth)) throw new ApiError(400, "Premier mois invalide (AAAA-MM)");
    data.startMonth = body.startMonth;
  }
  if (!partial || has("supplierId") || has("payeeName")) {
    const supplierId = typeof body.supplierId === "string" && body.supplierId ? body.supplierId : null;
    if (supplierId && !(await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } }))) {
      throw new ApiError(400, "Fournisseur introuvable");
    }
    data.supplierId = supplierId;
    data.payeeName = supplierId ? null : typeof body.payeeName === "string" ? body.payeeName.trim().replace(/\s+/g, " ").slice(0, 120) || null : null;
  }
  if (!partial || has("note")) data.note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;
  if (has("isActive")) data.isActive = Boolean(body.isActive);
  return data;
}

export const recurringInclude = {
  category: { select: { id: true, name: true } },
  location: { select: { id: true, name: true } },
  supplier: { select: { id: true, name: true } },
} as const;

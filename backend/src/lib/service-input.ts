import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-helpers";

// Champs d'un soin envoyés par le formulaire du catalogue. `currentId` :
// soin modifié (seuls les champs présents changent).
export async function parseServiceInput(body: Record<string, unknown>, currentId?: string) {
  const data: Prisma.ServiceUncheckedUpdateInput = {};
  const has = (key: string) => body[key] !== undefined;
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "");

  if (!currentId || has("name")) {
    const name = text(body.name, 120);
    if (!name) throw new ApiError(400, "Le nom du soin est requis (ex. : Consultation)");
    const other = await prisma.service.findUnique({ where: { name }, select: { id: true } });
    if (other && other.id !== currentId) throw new ApiError(409, `Le soin « ${name} » existe déjà`);
    data.name = name;
  }
  if (!currentId || has("price")) {
    const price = Number(body.price);
    if (body.price === "" || body.price === null || !Number.isFinite(price) || price < 0) {
      throw new ApiError(400, "Le prix doit être un montant positif ou nul");
    }
    data.price = Math.round(price * 100) / 100;
  }
  if (!currentId || has("category")) data.category = text(body.category, 60) || null;
  if (!currentId || has("unitLabel")) data.unitLabel = text(body.unitLabel, 20) || "acte";
  if (!currentId || has("description")) {
    data.description = typeof body.description === "string" ? body.description.trim().slice(0, 500) || null : null;
  }
  if (has("isActive")) data.isActive = Boolean(body.isActive);
  return data;
}

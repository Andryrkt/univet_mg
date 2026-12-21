import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-helpers";

// Valeur du filtre « emplacement » qui désigne les dépenses globales.
export const GLOBAL_LOCATION = "global";

// Emplacement d'une dépense ou d'un modèle récurrent : un identifiant
// d'emplacement, ou null pour une dépense globale (tous les emplacements).
export async function parseExpenseLocation(value: unknown): Promise<string | null> {
  if (value === null || value === GLOBAL_LOCATION) return null;
  if (typeof value !== "string" || !value) {
    throw new ApiError(400, "Choisissez un emplacement, ou « Global (tous les emplacements) » pour une dépense globale");
  }
  if (!(await prisma.location.findUnique({ where: { id: value }, select: { id: true } }))) {
    throw new ApiError(400, "Emplacement introuvable");
  }
  return value;
}

// Une dépense en espèces sort de la caisse d'un emplacement : une dépense
// globale ne peut être payée qu'en « Autre » (virement, chèque, mobile money).
export function assertGlobalIsOther(locationId: string | null | undefined, method: string | null | undefined) {
  if (!locationId && method === "CASH") {
    throw new ApiError(400, "Une dépense globale (tous les emplacements) ne peut pas être payée en espèces : les espèces sortent de la caisse d'un emplacement. Choisissez « Autre » ou un emplacement.");
  }
}

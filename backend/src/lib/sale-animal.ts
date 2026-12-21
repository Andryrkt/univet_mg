import type { Prisma, PrismaClient } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";

type Db = PrismaClient | Prisma.TransactionClient;

// Animal concerné par une vente : facultatif, mais s'il est donné il doit
// appartenir au client de la vente. Renvoie l'id validé ou null.
export async function resolveSaleAnimal(db: Db, clientId: string, raw: unknown): Promise<string | null> {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") throw new ApiError(400, "animalId invalide");
  const animal = await db.animal.findUnique({ where: { id: raw }, select: { clientId: true } });
  if (!animal || animal.clientId !== clientId) {
    throw new ApiError(400, "Cet animal n'appartient pas au client de la vente");
  }
  return raw;
}

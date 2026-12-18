import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";

type Tx = Prisma.TransactionClient;

// Toute vente ou tout encaissement doit se faire caisse ouverte à
// l'emplacement concerné : sinon l'argent ne serait compté dans aucune
// clôture de caisse (calcul par emplacement et par période d'ouverture).
export async function requireOpenCashSession(tx: Tx, locationId: string): Promise<void> {
  const session = await tx.cashSession.findFirst({ where: { locationId, closedAt: null }, select: { id: true } });
  if (session) return;
  const location = await tx.location.findUnique({ where: { id: locationId }, select: { name: true } });
  throw new ApiError(
    400,
    `La caisse n'est pas ouverte${location ? ` pour « ${location.name} »` : ""}. Ouvrez-la dans Ventes → Caisse avant de vendre ou d'encaisser.`
  );
}

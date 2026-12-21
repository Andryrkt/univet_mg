import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";

type Tx = Prisma.TransactionClient;

// Toute vente ou tout encaissement doit se faire caisse ouverte à
// l'emplacement concerné : sinon l'argent ne serait compté dans aucune
// clôture de caisse (calcul par emplacement et par période d'ouverture).
// Renvoie la session ouverte (pour y rattacher une dépense en espèces).
export async function requireOpenCashSession(
  tx: Tx,
  locationId: string,
  action = "de vendre ou d'encaisser"
): Promise<{ id: string; openingAmount: Prisma.Decimal; openedAt: Date }> {
  const session = await tx.cashSession.findFirst({
    where: { locationId, closedAt: null },
    select: { id: true, openingAmount: true, openedAt: true },
  });
  if (session) return session;
  const location = await tx.location.findUnique({ where: { id: locationId }, select: { name: true } });
  throw new ApiError(
    400,
    `La caisse n'est pas ouverte${location ? ` pour « ${location.name} »` : ""}. Ouvrez-la dans Ventes → Caisse avant ${action}.`
  );
}

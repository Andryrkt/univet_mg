import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";
import { requireOpenCashSession } from "@/lib/open-cash-session";
import { availableCash } from "@/lib/cash-session-totals";

// Sortie d'espèces pour une dépense (saisie, ou validation d'une dépense en
// attente) : la caisse de l'emplacement doit être ouverte et contenir assez
// d'espèces, sinon la clôture montrerait un écart inexpliqué. À appeler dans
// une transaction ; renvoie la session à laquelle rattacher la dépense.
export async function withdrawFromCash(
  tx: Prisma.TransactionClient,
  locationId: string,
  amount: number | Prisma.Decimal,
  action: string
): Promise<string> {
  const session = await requireOpenCashSession(tx, locationId, action);
  // Verrou sur la session : deux sorties simultanées ne peuvent pas puiser
  // chacune dans les mêmes espèces, ni passer pendant la clôture.
  await tx.$queryRaw`SELECT "id" FROM "CashSession" WHERE "id" = ${session.id} FOR UPDATE`;
  const stillOpen = await tx.cashSession.findFirst({ where: { id: session.id, closedAt: null }, select: { id: true } });
  if (!stillOpen) throw new ApiError(409, "La caisse vient d'être clôturée : rouvrez-la puis recommencez.");
  const available = await availableCash(tx, { ...session, locationId });
  if (available.lt(amount)) {
    const shown = Math.max(0, available.toNumber()).toLocaleString("fr-FR");
    throw new ApiError(400, `Espèces insuffisantes en caisse : ${shown} Ar disponibles. Réglez par un autre moyen ou vérifiez la caisse.`);
  }
  return session.id;
}

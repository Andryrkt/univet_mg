import { Prisma, type PrismaClient } from "@prisma/client";
import { COUNTED_EXPENSE } from "@/lib/expense-status";

type Db = PrismaClient | Prisma.TransactionClient;

// Additionne les paiements et les dépenses Espèces / Autre pour un emplacement
// donné, entre l'ouverture de la session et l'instant `until` (maintenant par
// défaut). Utilisé à la fois pour le calcul en direct (caisse encore ouverte)
// et pour figer les montants à la clôture. Les dépenses en espèces sont
// soustraites du montant théorique ; tout le reste n'est qu'informatif.
// Les dépenses annulées, à valider ou refusées ne comptent pas.
export async function computeCashSessionTotals(
  db: Db,
  params: { locationId: string; openedAt: Date; until?: Date }
) {
  const until = params.until ?? new Date();
  const window = { createdAt: { gte: params.openedAt, lte: until } };

  const [cashPayments, otherPayments, cashExpenses, otherExpenses] = await Promise.all([
    db.payment.aggregate({
      where: { method: "CASH", ...window, sale: { locationId: params.locationId } },
      _sum: { amount: true },
    }),
    db.payment.aggregate({
      where: { method: "OTHER", ...window, sale: { locationId: params.locationId } },
      _sum: { amount: true },
    }),
    db.expense.aggregate({
      where: { method: "CASH", locationId: params.locationId, ...COUNTED_EXPENSE, date: { gte: params.openedAt, lte: until } },
      _sum: { amount: true },
    }),
    db.expense.aggregate({
      where: { method: "OTHER", locationId: params.locationId, ...COUNTED_EXPENSE, date: { gte: params.openedAt, lte: until } },
      _sum: { amount: true },
    }),
  ]);

  return {
    cashPayments: cashPayments._sum.amount,
    otherPayments: otherPayments._sum.amount,
    cashExpenses: cashExpenses._sum.amount,
    otherExpenses: otherExpenses._sum.amount,
  };
}

// Espèces théoriquement présentes dans le tiroir d'une caisse ouverte :
// fond de caisse + encaissements en espèces − dépenses en espèces.
export async function availableCash(
  db: Db,
  session: { locationId: string; openedAt: Date; openingAmount: Prisma.Decimal }
): Promise<Prisma.Decimal> {
  const totals = await computeCashSessionTotals(db, session);
  return session.openingAmount
    .add(totals.cashPayments ?? new Prisma.Decimal(0))
    .sub(totals.cashExpenses ?? new Prisma.Decimal(0));
}

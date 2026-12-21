import type { Prisma } from "@prisma/client";

// Dépenses qui comptent (caisse, tableau de bord, rapport, totaux) : ni
// annulées, ni en attente de validation, ni refusées.
export const COUNTED_EXPENSE = {
  cancelledAt: null,
  approvalStatus: { in: ["NOT_REQUIRED", "APPROVED"] },
} satisfies Prisma.ExpenseWhereInput;

// La dépense d'un vendeur au-delà du plafond (Paramètres) doit être validée.
export function needsApproval(role: string, amount: number, threshold: number | null | undefined): boolean {
  return role === "SELLER" && threshold !== null && threshold !== undefined && amount > threshold;
}

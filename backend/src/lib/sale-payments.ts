import { Prisma, type PaymentMethod } from "@prisma/client";
import { ApiError } from "@/lib/api-helpers";

export type SalePaymentInput = { amount: Prisma.Decimal; method: PaymentMethod; cashReceived?: Prisma.Decimal };

// Paiement mixte envoyé sous la forme `payments: [{ method, amount, cashReceived? }]`
// (au plus une part par mode, montants > 0, cashReceived seulement pour les
// espèces et au moins égal à la part en espèces). Renvoie null si le corps
// n'utilise pas ce format (paiement à un seul mode).
export function parseSalePayments(body: { payments?: unknown }): SalePaymentInput[] | null {
  if (body.payments === undefined || body.payments === null) return null;
  if (!Array.isArray(body.payments) || body.payments.length === 0) {
    throw new ApiError(400, "payments doit être une liste non vide");
  }
  const seen = new Set<PaymentMethod>();
  return body.payments.map((raw: unknown) => {
    const p = (raw ?? {}) as { method?: unknown; amount?: unknown; cashReceived?: unknown };
    if (p.method !== "CASH" && p.method !== "OTHER") {
      throw new ApiError(400, "Mode de paiement invalide (CASH ou OTHER)");
    }
    if (seen.has(p.method)) {
      throw new ApiError(400, "Une seule part par mode de paiement");
    }
    seen.add(p.method);
    const amountNumber = Number(p.amount);
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      throw new ApiError(400, "Chaque part du paiement doit être un montant positif");
    }
    const amount = new Prisma.Decimal(amountNumber);
    let cashReceived: Prisma.Decimal | undefined;
    if (p.cashReceived !== undefined && p.cashReceived !== null && p.cashReceived !== "") {
      if (p.method !== "CASH") {
        throw new ApiError(400, "Le montant reçu ne concerne que la part en espèces");
      }
      cashReceived = new Prisma.Decimal(Number(p.cashReceived));
      if (cashReceived.lessThan(amount)) {
        throw new ApiError(400, "Le montant reçu ne peut pas être inférieur à la part payée en espèces");
      }
    }
    return { amount, method: p.method, cashReceived };
  });
}

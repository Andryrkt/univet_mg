import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError } from "@/lib/api-helpers";
import { parseTzOffset } from "@/lib/local-day";
import { buildSalesWhere } from "@/lib/sales-filters";

// Au-delà, l'export est refusé : il faut réduire la période ou filtrer.
const MAX_ROWS = 10000;

const STATUS_LABELS = { PAID: "Payé", PARTIAL: "Partiel", UNPAID: "Impayé" } as const;
const METHOD_LABELS = { CASH: "Espèces", OTHER: "Autre" } as const;

// Cellule texte : guillemets doublés, et apostrophe devant =, +, -, @ pour
// qu'un tableur n'interprète pas un nom saisi comme une formule. Un numéro
// de téléphone (+261 34…) n'est fait que de chiffres et signes : laissé tel quel.
function text(value: string | null | undefined): string {
  let v = (value ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@\t]/.test(v) && !/^[+\-\d\s().]+$/.test(v)) v = `'${v}`;
  return `"${v.replace(/"/g, '""')}"`;
}

// Montant au format français sans séparateur de milliers (1234,5) : reconnu
// comme nombre par Excel et LibreOffice réglés en français.
function amount(value: unknown): string {
  return String(Number(String(value ?? 0))).replace(".", ",");
}

function localDateTime(date: Date, tzOffset: number): string {
  const d = new Date(date.getTime() - tzOffset * 60 * 1000).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`;
}

// GET /api/sales/export : les ventes de l'historique (mêmes filtres que la
// liste, toutes pages) en CSV séparé par des points-virgules, UTF-8 avec BOM.
export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR", "SELLER"]);
    const { searchParams } = new URL(request.url);
    const where = buildSalesWhere(searchParams);
    const tzOffset = parseTzOffset(searchParams.get("tzOffset"));

    const count = await prisma.sale.count({ where });
    if (count > MAX_ROWS) {
      return NextResponse.json(
        { error: `Trop de ventes à exporter (${count}, maximum ${MAX_ROWS}). Réduisez la période ou ajoutez un filtre.` },
        { status: 400 },
      );
    }

    const sales = await prisma.sale.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        client: { select: { name: true, phone: true } },
        animal: { select: { name: true, species: true } },
        seller: { select: { name: true } },
        location: { select: { name: true } },
        items: { include: { product: { select: { name: true } } } },
        payments: { select: { method: true } },
        cancelledBy: { select: { name: true } },
      },
    });

    const header = [
      "Date",
      "Client",
      "Téléphone",
      "Animal",
      "Emplacement",
      "Vendeur",
      "Statut",
      "Remise (Ar)",
      "Montant total (Ar)",
      "Payé (Ar)",
      "Reste dû (Ar)",
      "Modes de paiement",
      "Articles",
      "Annulée le",
      "Annulée par",
      "Motif d'annulation",
    ];
    const lines = [header.map(text).join(";")];
    for (const sale of sales) {
      const total = Number(String(sale.totalAmount));
      const paid = Number(String(sale.amountPaid));
      const methods = Array.from(new Set(sale.payments.map((p) => METHOD_LABELS[p.method]))).join(", ");
      const items = sale.items
        .map(
          (item) =>
            `${item.quantity} ${item.unitLabel} ${item.product.name}` +
            (item.discountLabel ? ` [${item.discountLabel}]` : "") +
            (item.returnedQuantity > 0 ? ` (${item.returnedQuantity} retourné${item.returnedQuantity > 1 ? "s" : ""})` : ""),
        )
        .join(", ");
      lines.push(
        [
          text(localDateTime(sale.createdAt, tzOffset)),
          text(sale.client.name),
          text(sale.client.phone),
          text(sale.animal ? `${sale.animal.name} (${sale.animal.species})` : ""),
          text(sale.location.name),
          text(sale.seller.name),
          text(sale.cancelledAt ? "Annulée" : STATUS_LABELS[sale.paymentStatus]),
          amount(sale.discountAmount),
          amount(total),
          amount(paid),
          // Une vente annulée ne laisse rien à payer.
          amount(sale.cancelledAt ? 0 : Math.max(0, total - paid)),
          text(methods),
          text(items),
          text(sale.cancelledAt ? localDateTime(sale.cancelledAt, tzOffset) : ""),
          text(sale.cancelledBy?.name),
          text(sale.cancelReason),
        ].join(";"),
      );
    }

    const today = new Date(Date.now() - tzOffset * 60 * 1000).toISOString().slice(0, 10);
    return new NextResponse(`\uFEFF${lines.join("\r\n")}\r\n`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="ventes-${today}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

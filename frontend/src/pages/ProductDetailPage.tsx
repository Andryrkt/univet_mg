import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { Location, Product, PurchaseOrder, StockMovement } from "../lib/types";
import type { ActivePromotion } from "../lib/pricing";
import { formatAmount } from "../lib/format";
import { computeMargin, sellUnitMargin } from "../lib/margin";
import { expiredQuantity, formatExpiryDate, isExpired } from "../lib/expiry";
import { sellableAt, stockAt, stockByLocation } from "../lib/product-filters";
import { productPromotions } from "../lib/product-promos";
import { LocationStockTable, MarginValue, PromoBadge } from "../components/products/ProductBits";
import { HelpTooltip } from "../components/ui/HelpTooltip";

type SalesWindow = { quantity: number; revenue: number; lines: number };

type ProductDetail = {
  product: Product;
  sales: { last30: SalesWindow; last90: SalesWindow; lastSaleAt: string | null; lastSaleId: string | null };
  promotions: ActivePromotion[];
  purchases: {
    id: string;
    purchaseOrderId: string;
    orderDate: string;
    receivedAt: string | null;
    status: PurchaseOrder["status"];
    supplier: { id: string; name: string };
    locationName: string;
    quantityOrdered: number;
    quantityReceived: number;
    unitPrice: number;
  }[];
  movements: {
    id: string;
    type: StockMovement["type"];
    quantity: number;
    createdAt: string;
    locationName: string;
    expiryDate: string | null;
    note: string | null;
    createdBy: string;
  }[];
};

const movementLabel: Record<StockMovement["type"], string> = {
  PURCHASE_RECEPTION: "Réception fournisseur",
  SALE: "Vente",
  ADJUSTMENT: "Ajustement",
  TRANSFER_OUT: "Transfert (sortie)",
  TRANSFER_IN: "Transfert (entrée)",
  SALE_CANCELLATION: "Annulation de vente",
  SALE_RETURN: "Retour client",
  INVENTORY: "Inventaire",
};

const orderStatusLabel: Record<PurchaseOrder["status"], string> = {
  PENDING: "En attente",
  PARTIALLY_RECEIVED: "Partiellement reçue",
  RECEIVED: "Reçue",
  CANCELLED: "Annulée",
};

const cardClass = "rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900";
const linkButtonClass =
  "inline-flex items-center rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700";

function Card({ title, help, tour, children }: { title: string; help?: string; tour?: string; children: ReactNode }) {
  return (
    <section data-tour={tour} className={cardClass}>
      <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
        {title}
        {help && <HelpTooltip text={help} />}
      </h2>
      {children}
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">{value}</p>
      {sub && <p className="text-xs text-slate-500 dark:text-slate-400">{sub}</p>}
    </div>
  );
}

// Fiche produit : tout ce qu'on sait d'un produit sur une page.
export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const canWrite = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    Promise.all([
      api.get<ProductDetail>(`/products/${id}?tzOffset=${new Date().getTimezoneOffset()}`),
      api.get<Location[]>("/locations"),
    ])
      .then(([d, l]) => {
        setDetail(d);
        setLocations(l.filter((loc) => loc.isActive));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;
  if (error || !detail) return <p className="text-red-600 dark:text-red-400">{error ?? "Produit introuvable"}</p>;

  const { product: p, sales, purchases, movements } = detail;
  const unitName = p.unit.symbol ?? p.unit.name;
  const sellable = sellableAt(p);
  const total = stockAt(p);
  const expired = expiredQuantity(p);
  const promoLines = productPromotions(p, detail.promotions, "");
  const showCost = p.purchasePrice !== undefined;
  // Couverture : jours de stock vendable au rythme des ventes des 30 derniers jours.
  const dailySales = sales.last30.quantity / 30;
  const coverDays = dailySales > 0 ? Math.floor(sellable / dailySales) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/produits" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
            ← Produits
          </Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-xl font-semibold text-slate-900 dark:text-slate-100">
            {p.name}
            {!p.isActive && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                Désactivé
              </span>
            )}
            <PromoBadge lines={promoLines} linkToPromotions={canWrite} className="" />
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
              {p.category.code}
            </span>{" "}
            {p.category.name} · unité de stock : {p.unit.name}
            {p.sku ? ` · référence ${p.sku}` : ""}
            {p.barcode ? ` · code-barres ${p.barcode}` : ""}
            {p.expiryRequired ? " · date de péremption obligatoire" : ""}
          </p>
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <Link to={`/produits?produit=${p.id}&ajuster=1`} className={linkButtonClass}>
              Ajuster le stock
            </Link>
            <Link to={`/produits?produit=${p.id}&modifier=1`} className={linkButtonClass}>
              Modifier
            </Link>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Prix" tour="product-prices">
          <div className="space-y-3">
            <Stat label="Prix de vente" value={`${formatAmount(p.sellingPrice)} Ar`} sub={`par ${unitName}`} />
            {showCost && (
              <>
                <Stat label="Prix d'achat" value={`${formatAmount(p.purchasePrice ?? 0)} Ar`} />
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Marge</p>
                  <MarginValue margin={computeMargin(p.sellingPrice, p.purchasePrice)} />
                </div>
              </>
            )}
          </div>
        </Card>

        <Card
          title="Ventes"
          tour="product-sales"
          help="Ventes non annulées, retours déduits. Quantités en unité de stock (une boîte de 10 compte pour 10). Chiffre d'affaires des lignes, remises de ligne comprises, avant remise globale de la vente."
        >
          <div className="grid grid-cols-2 gap-3">
            <Stat label="30 derniers jours" value={`${sales.last30.quantity} ${unitName}`} sub={`${formatAmount(sales.last30.revenue)} Ar`} />
            <Stat label="90 derniers jours" value={`${sales.last90.quantity} ${unitName}`} sub={`${formatAmount(sales.last90.revenue)} Ar`} />
          </div>
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Dernière vente :{" "}
            {sales.lastSaleAt ? new Date(sales.lastSaleAt).toLocaleDateString("fr-FR") : "jamais vendu"}
          </p>
        </Card>

        <Card
          title="Stock"
          tour="product-stock"
          help="Stock vendable = stock en lots non périmés, tous emplacements. La couverture estime combien de jours il durera au rythme des ventes des 30 derniers jours."
        >
          <div className="space-y-3">
            <Stat
              label="Vendable"
              value={
                <span className={sellable <= p.alertThreshold ? "text-red-600 dark:text-red-400" : ""}>
                  {sellable} {unitName}
                </span>
              }
              sub={`seuil du produit : ${p.alertThreshold}${expired > 0 ? ` · ${expired} périmé${expired > 1 ? "s" : ""} sur ${total}` : ""}`}
            />
            <Stat
              label="Couverture"
              value={coverDays === null ? "—" : `${coverDays} jour${coverDays > 1 ? "s" : ""}`}
              sub={coverDays === null ? "aucune vente sur 30 jours" : undefined}
            />
          </div>
        </Card>
      </div>

      <Card title="Stock par emplacement">
        <LocationStockTable
          rows={stockByLocation(p, locations)}
          highlightLocationId=""
          onAdjust={undefined}
        />
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Lots en stock" help="Lots encore en stock, du plus proche de la péremption au plus lointain. Les lots périmés ne sont pas vendables.">
          {p.batches.length === 0 ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">Aucun lot en stock.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {p.batches.map((b) => (
                <li key={b.id} className="flex justify-between gap-3 py-1.5">
                  <span>
                    {b.location.name} —{" "}
                    {b.expiryDate ? (
                      <span className={isExpired(b.expiryDate) ? "font-medium text-red-600 dark:text-red-400" : ""}>
                        {isExpired(b.expiryDate) ? "périmé le" : "périme le"} {formatExpiryDate(b.expiryDate)}
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">sans date</span>
                    )}
                  </span>
                  <span className="font-medium">
                    {b.quantityRemaining} {unitName}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Unités de vente et promotions">
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            <li className="flex justify-between gap-3 py-1.5">
              <span>{p.unit.name} (unité de stock)</span>
              <span>{formatAmount(p.sellingPrice)} Ar</span>
            </li>
            {p.sellUnits.map((su) => (
              <li key={su.id} className="flex justify-between gap-3 py-1.5">
                <span>
                  {su.unit.name} = {su.conversionFactor} {unitName}
                  {su.barcode && <span className="block text-xs text-slate-400 dark:text-slate-500">code-barres {su.barcode}</span>}
                </span>
                <span className="text-right">
                  {formatAmount(su.sellingPrice)} Ar
                  {showCost && (
                    <span className="block text-xs">
                      marge <MarginValue margin={sellUnitMargin(su.sellingPrice, p.purchasePrice, su.conversionFactor)} />
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {promoLines.length > 0 ? (
            <ul className="mt-3 space-y-1 text-sm">
              {promoLines.map((l, i) => (
                <li key={`${l.promotionId}-${i}`} className="text-fuchsia-700 dark:text-fuchsia-300">
                  {l.promotionName} : {l.offer} — {l.where}, jusqu'au {l.endsAt.split("-").reverse().join("/")} inclus
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-400 dark:text-slate-500">Aucune promotion aujourd'hui.</p>
          )}
        </Card>
      </div>

      {canWrite && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Derniers achats fournisseurs" help="Les 10 dernières commandes fournisseur contenant ce produit, avec le prix d'achat payé.">
            {purchases.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">Aucune commande fournisseur.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-1 pr-2 text-left font-medium">Date</th>
                    <th className="py-1 pr-2 text-left font-medium">Fournisseur</th>
                    <th className="py-1 pr-2 text-right font-medium">Reçu</th>
                    <th className="py-1 text-right font-medium">Prix</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {purchases.map((o) => (
                    <tr key={o.id}>
                      <td className="py-1.5 pr-2">
                        <Link to={`/commandes/${o.purchaseOrderId}`} className="hover:underline">
                          {new Date(o.orderDate).toLocaleDateString("fr-FR")}
                        </Link>
                        <span className="block text-xs text-slate-400 dark:text-slate-500">{orderStatusLabel[o.status]}</span>
                      </td>
                      <td className="py-1.5 pr-2">
                        {o.supplier.name}
                        <span className="block text-xs text-slate-400 dark:text-slate-500">{o.locationName}</span>
                      </td>
                      <td className="py-1.5 pr-2 text-right">
                        {o.quantityReceived}/{o.quantityOrdered}
                      </td>
                      <td className="py-1.5 text-right">{formatAmount(o.unitPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Derniers mouvements de stock" help="Les 20 derniers mouvements de ce produit. L'historique complet est dans « Mouvements de stock ».">
            {movements.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">Aucun mouvement.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {movements.map((m) => (
                  <li key={m.id} className="flex justify-between gap-3 py-1.5">
                    <span>
                      {movementLabel[m.type]} · {m.locationName}
                      <span className="block text-xs text-slate-400 dark:text-slate-500">
                        {new Date(m.createdAt).toLocaleString("fr-FR")} · {m.createdBy}
                        {m.expiryDate ? ` · lot ${formatExpiryDate(m.expiryDate)}` : ""}
                        {m.note ? ` · ${m.note}` : ""}
                      </span>
                    </span>
                    <span className={`font-medium ${m.quantity < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/mouvements-stock" className="mt-3 inline-block text-sm text-slate-500 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-100">
              Tous les mouvements →
            </Link>
          </Card>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { Paginated, StockMovement } from "../lib/types";
import { SearchInput } from "../components/ui/SearchInput";
import { Pagination } from "../components/ui/Pagination";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { TableContainer } from "../components/ui/TableContainer";
import { formatExpiryDate } from "../lib/expiry";

const PAGE_SIZE = 25;

const typeLabel: Record<StockMovement["type"], string> = {
  PURCHASE_RECEPTION: "Réception fournisseur",
  SALE: "Vente",
  ADJUSTMENT: "Ajustement",
  TRANSFER_OUT: "Transfert (sortie)",
  TRANSFER_IN: "Transfert (entrée)",
  SALE_CANCELLATION: "Annulation de vente",
  SALE_RETURN: "Retour client",
  INVENTORY: "Inventaire",
};

export function StockMovementsPage() {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (debouncedSearch) params.set("search", debouncedSearch);
    api
      .get<Paginated<StockMovement>>(`/stock-movements?${params.toString()}`)
      .then((data) => {
        setMovements(data.items);
        setTotal(data.total);
        setTotalPages(data.totalPages);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"))
      .finally(() => setLoading(false));
  }, [page, debouncedSearch]);

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1.5">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Mouvements de stock</h1>
        <HelpTooltip text="Journal en lecture seule de tout ce qui fait varier le stock : réceptions fournisseur, ventes et annulations, ajustements manuels, transferts entre emplacements. Utile pour retracer l'historique d'un produit." />
      </div>

      <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par produit, emplacement, type…" className="max-w-sm" />

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <TableContainer scrollKey={page}>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Date</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Produit</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Emplacement</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  Type
                  <HelpTooltip text="« Réception fournisseur » et « Transfert (entrée) » ajoutent du stock. « Vente » et « Transfert (sortie) » en retirent. « Ajustement » = correction manuelle. « Annulation de vente » remet le stock vendu." />
                </span>
              </th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center justify-end gap-1.5">
                  Quantité
                  <HelpTooltip text="En vert : entrée de stock. En rouge : sortie de stock." />
                </span>
              </th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Par</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {movements.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  {search ? "Aucun résultat" : "Aucun mouvement"}
                </td>
              </tr>
            ) : (
              movements.map((m) => (
                <tr key={m.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{new Date(m.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{m.product.name}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{m.location.name}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                    {typeLabel[m.type]}
                    {m.productBatch?.expiryDate && (
                      <span className="block text-xs text-slate-400 dark:text-slate-500">
                        Lot périmant le {formatExpiryDate(m.productBatch.expiryDate)}
                      </span>
                    )}
                    {m.note && <span className="block text-xs text-slate-500 dark:text-slate-400">{m.note}</span>}
                  </td>
                  <td className={`px-4 py-2 text-right font-medium ${m.quantity >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                    {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{m.createdBy.name}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
    </div>
  );
}

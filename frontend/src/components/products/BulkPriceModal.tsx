import { useState } from "react";
import { api, ApiError } from "../../lib/api";
import type { Product } from "../../lib/types";
import { formatAmount } from "../../lib/format";
import {
  BULK_PRICE_MAX_PRODUCTS,
  BULK_PRICE_ROUNDINGS,
  computeNewPrice,
  validateBulkPriceOptions,
  type BulkPriceMode,
  type BulkPriceOptions,
  type BulkPriceTarget,
} from "../../lib/bulk-price";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { HelpTooltip } from "../ui/HelpTooltip";

type Result = { updated: number; sellUnitsUpdated: number; skipped: { productId: string; name: string; reason: string }[] };

type PreviewRow = { key: string; name: string; old: number; next: number | null; reason: string | null };

const fieldClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

// Modification des prix de plusieurs produits à la fois (Admin/Modérateur) :
// aperçu calculé ici, enregistrement recalculé par le serveur.
export function BulkPriceModal({
  products,
  open,
  onClose,
  onDone,
}: {
  products: Product[];
  open: boolean;
  onClose: () => void;
  onDone: (result: Result) => void;
}) {
  const [target, setTarget] = useState<BulkPriceTarget>("selling");
  const [mode, setMode] = useState<BulkPriceMode>("percent");
  const [value, setValue] = useState("");
  const [rounding, setRounding] = useState(10);
  const [includeSellUnits, setIncludeSellUnits] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options: BulkPriceOptions = { target, mode, value: Number(value.replace(",", ".")), rounding };
  const invalid = value.trim() === "" ? null : validateBulkPriceOptions(options);
  const ready = value.trim() !== "" && !invalid;
  const withSellUnits = target === "selling" && includeSellUnits;

  const rows: PreviewRow[] = [];
  if (ready) {
    for (const p of products) {
      const purchase = Number(p.purchasePrice ?? 0);
      const old = target === "selling" ? Number(p.sellingPrice) : purchase;
      const c = computeNewPrice(old, purchase, 1, options);
      rows.push({ key: p.id, name: p.name, old, next: "newPrice" in c ? c.newPrice : null, reason: "skip" in c ? c.skip : null });
      if (withSellUnits) {
        for (const su of p.sellUnits) {
          const sc = computeNewPrice(Number(su.sellingPrice), purchase * su.conversionFactor, su.conversionFactor, options);
          if ("skip" in sc && sc.skip === "Prix inchangé") continue;
          rows.push({
            key: su.id,
            name: `${p.name} (${su.unit.name})`,
            old: Number(su.sellingPrice),
            next: "newPrice" in sc ? sc.newPrice : null,
            reason: "skip" in sc ? sc.skip : null,
          });
        }
      }
    }
  }
  const changes = rows.filter((r) => r.next !== null).length;
  const tooMany = products.length > BULK_PRICE_MAX_PRODUCTS;

  function close() {
    setError(null);
    onClose();
  }

  async function apply() {
    setSaving(true);
    setError(null);
    try {
      const result = await api.post<Result>("/products/bulk-price", {
        productIds: products.map((p) => p.id),
        target,
        mode,
        value: options.value,
        rounding,
        includeSellUnits: withSellUnits,
      });
      setValue("");
      onDone(result);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de l'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  const unitLabel = mode === "amount" ? "Ar" : "%";

  return (
    <Modal open={open} onClose={close} title={`Modifier les prix — ${products.length} produit${products.length > 1 ? "s" : ""}`} wide>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Prix à modifier
            <select
              value={target}
              onChange={(e) => {
                const t = e.target.value as BulkPriceTarget;
                setTarget(t);
                if (t === "purchase" && mode === "margin") setMode("percent");
              }}
              className={fieldClass}
            >
              <option value="selling">Prix de vente</option>
              <option value="purchase">Prix d'achat</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              Modification
              <HelpTooltip text="Pourcentage : +5 augmente de 5 %, −10 baisse de 10 %. Montant : ajouté au prix de l'unité de stock (−200 pour baisser) ; pour une unité de vente, il est multiplié par sa conversion. Marge : fixe le prix de vente pour que la marge représente ce pourcentage du prix (ex. 30 % : coût 700 → prix 1 000) ; les produits sans prix d'achat sont ignorés." />
            </span>
            <select value={mode} onChange={(e) => setMode(e.target.value as BulkPriceMode)} className={fieldClass}>
              <option value="percent">Augmenter ou baisser de … %</option>
              <option value="amount">Augmenter ou baisser de … Ar</option>
              {target === "selling" && <option value="margin">Appliquer une marge de … %</option>}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Valeur ({unitLabel})
            <input
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={mode === "margin" ? "ex. 30" : mode === "amount" ? "ex. 500 ou -200" : "ex. 5 ou -10"}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Arrondir à
            <select value={rounding} onChange={(e) => setRounding(Number(e.target.value))} className={fieldClass}>
              {BULK_PRICE_ROUNDINGS.map((r) => (
                <option key={r} value={r}>
                  {r} Ar
                </option>
              ))}
            </select>
          </label>
        </div>
        {target === "selling" && (
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeSellUnits}
              onChange={(e) => setIncludeSellUnits(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
            />
            Appliquer aussi aux unités de vente (boîte, flacon…)
          </label>
        )}

        {invalid && <p className="text-sm text-red-600 dark:text-red-400">{invalid}</p>}
        {tooMany && (
          <p className="text-sm text-red-600 dark:text-red-400">
            Au plus {BULK_PRICE_MAX_PRODUCTS} produits à la fois : affinez la sélection.
          </p>
        )}

        {ready && (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950">
                <tr className="text-slate-500 dark:text-slate-400">
                  <th className="px-3 py-1.5 text-left font-medium">Produit</th>
                  <th className="px-3 py-1.5 text-right font-medium">Actuel</th>
                  <th className="px-3 py-1.5 text-right font-medium">Nouveau</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.key} className={r.next === null ? "text-slate-400 dark:text-slate-500" : ""}>
                    <td className="px-3 py-1.5">{r.name}</td>
                    <td className="px-3 py-1.5 text-right">{formatAmount(r.old)}</td>
                    <td className="px-3 py-1.5 text-right">
                      {r.next !== null ? (
                        <span className={r.next < r.old ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}>
                          {formatAmount(r.next)}
                        </span>
                      ) : (
                        <span className="text-xs">{r.reason}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}

        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {ready ? `${changes} prix modifié${changes > 1 ? "s" : ""}` : "Saisissez une valeur pour voir l'aperçu."}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={close}>
              Annuler
            </Button>
            <Button onClick={apply} disabled={!ready || changes === 0 || saving || tooMany}>
              {saving ? "Enregistrement…" : "Appliquer"}
            </Button>
          </div>
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500">
          Les ventes déjà faites gardent leur prix. Les promotions en prix fixe ne changent pas.
        </p>
      </div>
    </Modal>
  );
}

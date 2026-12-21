import { useState, type ChangeEvent } from "react";
import { api, ApiError } from "../../lib/api";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";

type Row = { line: number; name: string; action: "create" | "update" | "unchanged" | "error"; changes: string[]; errors: string[] };
type Preview = { fileErrors: string[]; summary: { create: number; update: number; unchanged: number; error: number }; rows: Row[]; applied: boolean };

const actionLabel: Record<Row["action"], string> = {
  create: "Nouveau",
  update: "Modifié",
  unchanged: "Inchangé",
  error: "Erreur",
};
const actionClass: Record<Row["action"], string> = {
  create: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
  update: "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300",
  unchanged: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  error: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
};

// Un CSV enregistré par Excel en français est souvent en Windows-1252 : on
// essaie l'UTF-8 strict, sinon on relit en Windows-1252.
async function readCsvFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

// Import de produits : aperçu ligne par ligne, puis enregistrement si aucune erreur.
export function ImportProductsModal({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: (message: string) => void }) {
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setCsv(null);
    setFileName("");
    setPreview(null);
    setError(null);
  }

  function close() {
    reset();
    onClose();
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const text = await readCsvFile(file);
      setCsv(text);
      setFileName(file.name);
      setPreview(await api.post<Preview>("/products/import", { csv: text }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Lecture du fichier impossible");
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!csv) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<Preview>("/products/import", { csv, apply: true });
      const { create, update } = res.summary;
      reset();
      onImported(
        `Import terminé : ${create} produit${create > 1 ? "s" : ""} créé${create > 1 ? "s" : ""}, ${update} modifié${update > 1 ? "s" : ""}.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'import");
    } finally {
      setBusy(false);
    }
  }

  const rows = (preview?.rows ?? [])
    .filter((r) => showUnchanged || r.action !== "unchanged")
    .sort((a, b) => Number(b.action === "error") - Number(a.action === "error") || a.line - b.line);
  const canApply = !!preview && preview.fileErrors.length === 0 && preview.summary.error === 0 && preview.summary.create + preview.summary.update > 0;

  return (
    <Modal open={open} onClose={close} title="Importer des produits" wide>
      <div className="space-y-4 text-sm">
        <div className="space-y-1 text-slate-600 dark:text-slate-400">
          <p>
            Fichier CSV avec une ligne d'en-tête, comme celui de « Exporter » (le plus simple : exportez, modifiez dans le tableur, puis
            importez). Colonnes reconnues : Référence, Nom, Code catégorie ou Catégorie, Unité, Prix d'achat, Prix de vente, Seuil
            d'alerte, Péremption obligatoire, Actif (oui/non). Les colonnes de stock sont ignorées.
          </p>
          <p>
            Un produit est retrouvé par sa référence, sinon par son nom ; sinon il est créé. Une colonne absente ou une cellule vide garde la
            valeur actuelle. Le code catégorie est prioritaire sur le nom. Catégories et unités doivent déjà exister.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center rounded-lg bg-slate-100 px-3 py-2 font-medium text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">
          {fileName ? "Choisir un autre fichier" : "Choisir un fichier CSV"}
          <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
        </label>
        {fileName && <span className="ml-3 text-slate-500 dark:text-slate-400">{fileName}</span>}
        {busy && !preview && <p className="text-slate-400 dark:text-slate-500">Analyse…</p>}

        {preview && (
          <>
            {preview.fileErrors.map((e) => (
              <p key={e} className="font-medium text-red-600 dark:text-red-400">
                {e}
              </p>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              {(["create", "update", "unchanged", "error"] as const).map((a) => (
                <span key={a} className={`rounded px-2 py-0.5 text-xs font-medium ${actionClass[a]}`}>
                  {actionLabel[a]} : {preview.summary[a]}
                </span>
              ))}
              {preview.summary.unchanged > 0 && (
                <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <input type="checkbox" checked={showUnchanged} onChange={(e) => setShowUnchanged(e.target.checked)} />
                  Afficher les inchangés
                </label>
              )}
            </div>
            {rows.length > 0 && (
              <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950">
                    <tr className="text-xs text-slate-500 dark:text-slate-400">
                      <th className="px-3 py-1.5 text-left font-medium">Ligne</th>
                      <th className="px-3 py-1.5 text-left font-medium">Produit</th>
                      <th className="px-3 py-1.5 text-left font-medium">Action</th>
                      <th className="px-3 py-1.5 text-left font-medium">Détail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((r) => (
                      <tr key={r.line}>
                        <td className="px-3 py-1.5 text-slate-400 dark:text-slate-500">{r.line}</td>
                        <td className="px-3 py-1.5">{r.name || "—"}</td>
                        <td className="px-3 py-1.5">
                          <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${actionClass[r.action]}`}>{actionLabel[r.action]}</span>
                        </td>
                        <td className={`px-3 py-1.5 text-xs ${r.action === "error" ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>
                          {r.action === "error" ? r.errors.join(" · ") : r.changes.join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {preview.summary.error > 0 && (
              <p className="text-red-600 dark:text-red-400">Corrigez les lignes en erreur dans le fichier puis choisissez-le à nouveau.</p>
            )}
          </>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>
            Annuler
          </Button>
          <Button onClick={apply} disabled={!canApply || busy}>
            {busy && preview ? "Import…" : "Importer"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";
import type { Expense } from "../../lib/types";
import { formatAmount } from "../../lib/format";
import { categoryLabel } from "../../lib/expense-categories";
import { expenseLocationName } from "../../lib/expense-location";
import { Modal } from "../ui/Modal";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { RECEIPT_ACCEPT, formatFileSize, prepareReceiptFile, receiptFileError } from "../../lib/receipt-file";

type ReceiptFields = Pick<Expense, "receiptNumber" | "receiptName" | "receiptMime" | "receiptSize">;

// Justificatif d'une dépense : aperçu du fichier (photo ou PDF), téléchargement
// et, pour l'auteur ou un Admin/Modérateur, numéro de pièce, ajout,
// remplacement ou retrait du fichier.
export function ReceiptModal({
  expense,
  canEdit,
  onClose,
  onChanged,
}: {
  expense: Expense;
  canEdit: boolean;
  onClose: () => void;
  onChanged: (id: string, fields: ReceiptFields) => void;
}) {
  const [fields, setFields] = useState<ReceiptFields>({
    receiptNumber: expense.receiptNumber,
    receiptName: expense.receiptName,
    receiptMime: expense.receiptMime,
    receiptSize: expense.receiptSize,
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [number, setNumber] = useState(expense.receiptNumber ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [version, setVersion] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  // Le fichier est lu avec la session (cookie) puis affiché depuis la mémoire.
  useEffect(() => {
    setPreviewUrl(null);
    setPreviewError(null);
    if (!fields.receiptName) return;
    let url: string | null = null;
    let cancelled = false;
    api
      .blob(`/expenses/${expense.id}/receipt`)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPreviewUrl(url);
      })
      .catch((e) => {
        if (!cancelled) setPreviewError(e instanceof ApiError ? e.message : "Impossible d'afficher le justificatif");
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [expense.id, fields.receiptName, version]);

  function apply(updated: ReceiptFields) {
    setFields(updated);
    onChanged(expense.id, updated);
  }

  async function send(form: FormData) {
    setSaving(true);
    setError(null);
    try {
      apply(await api.upload<ReceiptFields>(`/expenses/${expense.id}/receipt`, form));
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function saveNumber(e: FormEvent) {
    e.preventDefault();
    const form = new FormData();
    form.set("number", number);
    await send(form);
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    const prepared = await prepareReceiptFile(file);
    const problem = receiptFileError(prepared);
    if (problem) {
      setError(problem);
      return;
    }
    const form = new FormData();
    form.set("file", prepared);
    await send(form);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function removeFile() {
    setSaving(true);
    setError(null);
    try {
      apply(await api.delete<ReceiptFields>(`/expenses/${expense.id}/receipt`));
      setConfirmRemove(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors du retrait");
    } finally {
      setSaving(false);
    }
  }

  const isPdf = fields.receiptMime === "application/pdf";

  return (
    <Modal open onClose={onClose} title="Justificatif" wide>
      <div className="space-y-4 text-sm">
        <p className="text-slate-500 dark:text-slate-400">
          {categoryLabel(expense.category)} — <span className="font-medium text-slate-900 dark:text-slate-100">{formatAmount(expense.amount)} Ar</span>{" "}
          · {expenseLocationName(expense.location)} · {new Date(expense.date).toLocaleString()}
          {fields.receiptNumber ? ` · pièce n° ${fields.receiptNumber}` : ""}
        </p>

        {fields.receiptName ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-slate-600 dark:text-slate-300">
                {fields.receiptName}
                {fields.receiptSize ? ` · ${formatFileSize(fields.receiptSize)}` : ""}
              </p>
              {previewUrl && (
                <div className="flex gap-3">
                  <a href={previewUrl} target="_blank" rel="noreferrer" className="text-slate-600 underline hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100">
                    Ouvrir dans un onglet
                  </a>
                  <a href={previewUrl} download={fields.receiptName} className="text-slate-600 underline hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100">
                    Télécharger
                  </a>
                </div>
              )}
            </div>
            <div className="flex min-h-40 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
              {previewError ? (
                <p className="p-4 text-red-600 dark:text-red-400">{previewError}</p>
              ) : !previewUrl ? (
                <p className="p-4 text-slate-400 dark:text-slate-500">Chargement…</p>
              ) : isPdf ? (
                <iframe src={previewUrl} title={`Justificatif ${fields.receiptName}`} className="h-[60vh] w-full rounded-lg" />
              ) : (
                <img src={previewUrl} alt={`Justificatif ${fields.receiptName}`} className="max-h-[60vh] max-w-full object-contain" />
              )}
            </div>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Aucun fichier joint.
            {canEdit ? " Ajoutez la photo ou le PDF du reçu ci-dessous." : ""}
          </p>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}

        {canEdit && (
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <form onSubmit={saveNumber} className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Input
                  label="N° de pièce"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  placeholder="Facture, reçu…"
                  maxLength={100}
                />
              </div>
              <Button type="submit" variant="secondary" disabled={saving || number.trim() === (fields.receiptNumber ?? "")}>
                Enregistrer le numéro
              </Button>
            </form>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInput}
                type="file"
                accept={RECEIPT_ACCEPT}
                className="hidden"
                onChange={(e) => chooseFile(e.target.files?.[0])}
              />
              <Button type="button" variant="secondary" disabled={saving} onClick={() => fileInput.current?.click()}>
                {saving ? "Envoi…" : fields.receiptName ? "Remplacer le fichier" : "Joindre un fichier"}
              </Button>
              {fields.receiptName &&
                (confirmRemove ? (
                  <>
                    <span className="text-slate-600 dark:text-slate-300">Retirer le fichier ?</span>
                    <Button type="button" variant="danger" disabled={saving} onClick={removeFile}>
                      Oui, retirer
                    </Button>
                    <Button type="button" variant="secondary" disabled={saving} onClick={() => setConfirmRemove(false)}>
                      Non
                    </Button>
                  </>
                ) : (
                  <Button type="button" variant="secondary" disabled={saving} onClick={() => setConfirmRemove(true)}>
                    Retirer le fichier
                  </Button>
                ))}
              <span className="text-xs text-slate-500 dark:text-slate-400">Photo (JPEG, PNG, WebP) ou PDF, 10 Mo au maximum.</span>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

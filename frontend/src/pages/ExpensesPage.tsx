import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { categoryLabel, orderedCategories } from "../lib/expense-categories";
import { GLOBAL_LOCATION, GLOBAL_LOCATION_LABEL, expenseLocationName } from "../lib/expense-location";
import type { CashSession, DueRecurringExpense, Expense, ExpenseCategory, Location, Paginated } from "../lib/types";
import { monthLabel } from "../lib/expense-report";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { AmountInput } from "../components/ui/AmountInput";
import { Select } from "../components/ui/Select";
import { SearchInput } from "../components/ui/SearchInput";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { Pagination } from "../components/ui/Pagination";
import { formatAmount } from "../lib/format";
import { TableContainer } from "../components/ui/TableContainer";
import { Modal } from "../components/ui/Modal";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { useBudgets } from "../lib/expense-budgets";
import { ReceiptModal } from "../components/expenses/ReceiptModal";
import { PayeeSelect } from "../components/expenses/PayeeSelect";
import { payeeFields, payeeValue } from "../lib/payee";
import { PaperclipIcon } from "../components/ui/icons";
import { RECEIPT_ACCEPT, formatFileSize, prepareReceiptFile, receiptFileError } from "../lib/receipt-file";

// Jour local (AAAA-MM-JJ) d'une date, pour la règle « le jour même ».
function localDay(date: string | Date): string {
  return new Date(date).toLocaleDateString("sv-SE");
}

const PAGE_SIZE = 25;

// Totaux de la sélection renvoyés par GET /expenses (dépenses annulées exclues).
type ExpenseTotals = {
  count: number;
  amount: number;
  cash: number;
  other: number;
  cancelledCount: number;
  pendingCount: number;
  pendingAmount: number;
  // filtre sur un emplacement : dépenses globales de la sélection, non comptées
  globalCount?: number;
  globalAmount?: number;
};

type StatusFilter = "" | "counted" | "pending" | "rejected" | "cancelled";
const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "", label: "Tous les statuts" },
  { value: "counted", label: "Comptées" },
  { value: "pending", label: "À valider" },
  { value: "rejected", label: "Refusées" },
  { value: "cancelled", label: "Annulées" },
];

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

const filterSelectClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

const emptyForm = {
  categoryId: "",
  locationId: "",
  amount: "",
  method: "CASH" as "CASH" | "OTHER",
  note: "",
  receiptNumber: "",
  // Bénéficiaire : "" (aucun), "s:<id fournisseur>" ou "t:<nom libre>".
  payee: "",
};

// Nom affiché du bénéficiaire d'une dépense.
function payeeLabel(e: Expense): string | null {
  return e.supplier?.name ?? e.payeeName;
}

export function ExpensesPage() {
  const { user } = useAuth();
  const isManager = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const { settings } = useSettings();
  const approvalThreshold = settings.expenseApprovalThreshold;
  const [searchParams] = useSearchParams();
  // ?statut=pending (lien du tableau de bord) préremplit le filtre.
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const fromUrl = searchParams.get("statut") ?? "";
    return STATUS_FILTERS.some((f) => f.value === fromUrl) ? (fromUrl as StatusFilter) : "";
  });
  // Admin/Modérateur : nombre de dépenses à valider (toutes, hors filtres).
  const [pendingToReview, setPendingToReview] = useState(0);
  const [decisionTarget, setDecisionTarget] = useState<{ expense: Expense; decision: "approve" | "reject" } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [deciding, setDeciding] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Expense | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [form, setForm] = useState(emptyForm);
  // Fichier justificatif choisi dans le formulaire (envoyé après la création).
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptInputKey, setReceiptInputKey] = useState(0);
  const [receiptTarget, setReceiptTarget] = useState<Expense | null>(null);
  const [receiptFilter, setReceiptFilter] = useState<"" | "with" | "without">("");
  // Relance la liste des bénéficiaires après une saisie (nouveau nom libre).
  const [payeeReload, setPayeeReload] = useState(0);
  // Rappels des dépenses récurrentes, et rappel en cours d'enregistrement.
  const [dueRecurring, setDueRecurring] = useState<DueRecurringExpense[]>([]);
  const [recurringLink, setRecurringLink] = useState<{ id: string; month: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  // Caisse de l'emplacement choisi : une dépense en espèces exige qu'elle soit
  // ouverte et ne peut dépasser les espèces théoriquement dans le tiroir.
  // null = inconnu (chargement ou erreur : le serveur vérifie de toute façon).
  const [cash, setCash] = useState<{ open: boolean; available: number } | null>(null);
  const [cashReload, setCashReload] = useState(0);
  // Filtres de la liste et totaux de toute la sélection.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState<"" | "CASH" | "OTHER">("");
  const [authorFilter, setAuthorFilter] = useState("");
  const [allLocations, setAllLocations] = useState<Location[]>([]);
  const [authors, setAuthors] = useState<{ id: string; name: string }[]>([]);
  const [totals, setTotals] = useState<ExpenseTotals | null>(null);
  const [exporting, setExporting] = useState(false);

  const hasFilters = Boolean(
    search || dateFrom || dateTo || categoryFilter || locationFilter || methodFilter || authorFilter || receiptFilter || statusFilter
  );

  function resetFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setCategoryFilter("");
    setLocationFilter("");
    setMethodFilter("");
    setAuthorFilter("");
    setReceiptFilter("");
    setStatusFilter("");
  }

  // Filtres actifs, communs à la liste et à l'export CSV.
  function filterParams(): URLSearchParams {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    params.set("tzOffset", String(new Date().getTimezoneOffset()));
    if (categoryFilter) params.set("categoryId", categoryFilter);
    if (locationFilter) params.set("locationId", locationFilter);
    if (methodFilter) params.set("method", methodFilter);
    if (authorFilter) params.set("authorId", authorFilter);
    if (receiptFilter) params.set("receipt", receiptFilter);
    if (statusFilter) params.set("status", statusFilter);
    return params;
  }

  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const day = new Date(Date.now() - new Date().getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 10);
      await api.download(`/expenses/export?${filterParams().toString()}`, `depenses-${day}.csv`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur lors de l'export");
    } finally {
      setExporting(false);
    }
  }

  async function loadExpenses() {
    const params = filterParams();
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    const data = await api.get<Paginated<Expense> & { totals?: ExpenseTotals }>(`/expenses?${params.toString()}`);
    setExpenses(data.items);
    setTotal(data.total);
    setTotalPages(data.totalPages);
    setTotals(data.totals ?? null);
  }

  function loadPendingToReview() {
    if (!isManager) return;
    api
      .get<Paginated<Expense>>("/expenses?status=pending&page=1&pageSize=1")
      .then((d) => setPendingToReview(d.total))
      .catch(() => undefined);
  }

  function openDecision(expense: Expense, decision: "approve" | "reject") {
    setDecisionTarget({ expense, decision });
    setDecisionNote("");
    setDecisionError(null);
  }

  async function confirmDecision(ev: FormEvent) {
    ev.preventDefault();
    if (!decisionTarget) return;
    setDeciding(true);
    setDecisionError(null);
    try {
      await api.post(`/expenses/${decisionTarget.expense.id}/decision`, { decision: decisionTarget.decision, note: decisionNote });
      setNotice(
        decisionTarget.decision === "reject"
          ? "Dépense refusée : elle reste dans la liste mais ne compte pas."
          : decisionTarget.expense.method === "CASH"
            ? "Dépense validée : la somme peut être sortie de la caisse, elle y est déduite dès maintenant."
            : "Dépense validée : elle compte désormais dans les dépenses."
      );
      setDecisionTarget(null);
      setCashReload((n) => n + 1);
      loadPendingToReview();
      await loadExpenses();
    } catch (e) {
      setDecisionError(e instanceof ApiError ? e.message : "Erreur lors de la décision");
    } finally {
      setDeciding(false);
    }
  }


  function loadAuthors() {
    api
      .get<{ id: string; name: string }[]>("/expenses/authors")
      .then(setAuthors)
      .catch(() => setAuthors([]));
  }

  async function load() {
    try {
      const [c, l] = await Promise.all([
        api.get<ExpenseCategory[]>("/expense-categories"),
        api.get<Location[]>("/locations"),
      ]);
      setCategories(c);
      setAllLocations(l);
      const activeLocations = l.filter((loc) => loc.isActive);
      setLocations(activeLocations);
      setForm((prev) => ({ ...prev, locationId: prev.locationId || activeLocations[0]?.id || "" }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de chargement");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    loadAuthors();
    loadPendingToReview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, dateFrom, dateTo, categoryFilter, locationFilter, methodFilter, authorFilter, receiptFilter, statusFilter]);

  useEffect(() => {
    loadExpenses().catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, dateFrom, dateTo, categoryFilter, locationFilter, methodFilter, authorFilter, receiptFilter, statusFilter]);

  useEffect(() => {
    setCash(null);
    if (!form.locationId || form.locationId === GLOBAL_LOCATION) return;
    let cancelled = false;
    api
      .get<CashSession[]>(`/cash-sessions?locationId=${encodeURIComponent(form.locationId)}&status=open`)
      .then((sessions) => {
        if (cancelled) return;
        const s = sessions[0];
        setCash(
          s
            ? {
                open: true,
                available:
                  Number(s.openingAmount) + Number(s.liveCashCollected ?? 0) - Number(s.liveCashExpenses ?? 0),
              }
            : { open: false, available: 0 }
        );
      })
      .catch(() => {
        if (!cancelled) setCash(null);
      });
    return () => {
      cancelled = true;
    };
  }, [form.locationId, cashReload]);

  // Rappels rechargés avec la caisse : après une saisie, une annulation (le
  // mois redevient à enregistrer) ou une décision.
  useEffect(() => {
    api
      .get<DueRecurringExpense[]>(`/recurring-expenses/due?tzOffset=${new Date().getTimezoneOffset()}`)
      .then(setDueRecurring)
      .catch(() => setDueRecurring([]));
  }, [cashReload]);

  function startRecurring(d: DueRecurringExpense) {
    setForm({
      ...emptyForm,
      categoryId: d.category.id,
      locationId: d.location?.id ?? GLOBAL_LOCATION,
      amount: String(Number(d.amount)),
      method: d.method,
      payee: payeeValue(d.supplier?.id, d.payeeName),
      note: d.note ? `${d.note} — ${monthLabel(d.month)}` : `${d.name} — ${monthLabel(d.month)}`,
    });
    setRecurringLink({ id: d.recurringExpenseId, month: d.month, name: d.name });
    document.querySelector('[data-tour="expense-form"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function skipRecurring(d: DueRecurringExpense) {
    if (!confirm(`Ignorer « ${d.name} » pour ${monthLabel(d.month)} ? Le rappel de ce mois disparaîtra.`)) return;
    setError(null);
    try {
      await api.post(`/recurring-expenses/${d.recurringExpenseId}/skip`, { month: d.month, tzOffset: new Date().getTimezoneOffset() });
      if (recurringLink?.id === d.recurringExpenseId && recurringLink.month === d.month) setRecurringLink(null);
      setCashReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur");
    }
  }

  // Vendeur au-delà du plafond : la dépense sera « à valider » et rien ne
  // sort de la caisse maintenant (la caisse n'a donc pas à être ouverte).
  const formNeedsApproval = !isManager && approvalThreshold !== null && Number(form.amount) > approvalThreshold;
  const isGlobal = form.locationId === GLOBAL_LOCATION;
  const isCash = form.method === "CASH" && !isGlobal;
  const cashClosed = isCash && !formNeedsApproval && cash?.open === false;
  const overCash = isCash && !formNeedsApproval && cash?.open === true && Number(form.amount) > cash.available;
  const locationName = locations.find((l) => l.id === form.locationId)?.name;
  // Budget du mois de la catégorie choisie (rechargé avec la caisse, après
  // chaque saisie, annulation ou décision).
  const budgets = useBudgets("", cashReload);
  // Budget propre à la catégorie, sinon celui de sa catégorie principale.
  const categoryBudget =
    budgets?.find((b) => b.categoryId === form.categoryId) ?? budgets?.find((b) => b.categoryIds?.includes(form.categoryId)) ?? null;
  const formAmount = Number(form.amount) || 0;
  const budgetOverflow = categoryBudget ? categoryBudget.spent + formAmount - categoryBudget.budget : 0;

  // Admin/Modérateur : toujours. Vendeur : sa dépense, le jour même (le
  // serveur vérifie aussi que la caisse n'est pas clôturée).
  // Une dépense à valider peut être retirée par son auteur à tout moment ;
  // une dépense refusée ne compte déjà pas.
  function canCancel(e: Expense): boolean {
    if (e.cancelledAt || e.approvalStatus === "REJECTED") return false;
    if (isManager) return true;
    if (e.createdBy.id !== user?.id) return false;
    return e.approvalStatus === "PENDING" || localDay(e.createdAt) === localDay(new Date());
  }

  // Justificatif : l'auteur ou un Admin/Modérateur, tant que la dépense n'est pas annulée.
  function canEditReceipt(e: Expense): boolean {
    return !e.cancelledAt && e.approvalStatus !== "REJECTED" && (isManager || e.createdBy.id === user?.id);
  }

  function updateReceipt(id: string, fields: Pick<Expense, "receiptNumber" | "receiptName" | "receiptMime" | "receiptSize">) {
    setExpenses((list) => list.map((x) => (x.id === id ? { ...x, ...fields } : x)));
  }

  function openCancel(e: Expense) {
    setCancelTarget(e);
    setCancelReason("");
    setCancelError(null);
  }

  async function confirmCancel(ev: FormEvent) {
    ev.preventDefault();
    if (!cancelTarget) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await api.post<{ ok: boolean; closedSession: boolean }>(`/expenses/${cancelTarget.id}/cancel`, {
        reason: cancelReason,
        tzOffset: new Date().getTimezoneOffset(),
      });
      setNotice(
        res.closedSession
          ? "Dépense annulée. Sa caisse était déjà clôturée : la clôture n'a pas été modifiée (l'écart constaté reste tel quel)."
          : "Dépense annulée : elle ne compte plus dans la caisse ni dans le tableau de bord."
      );
      setCancelTarget(null);
      setCashReload((n) => n + 1);
      loadPendingToReview();
      await loadExpenses();
    } catch (e) {
      setCancelError(e instanceof ApiError ? e.message : "Erreur lors de l'annulation");
    } finally {
      setCancelling(false);
    }
  }

  async function handleCreateCategory(rawName: string) {
    const name = rawName.trim();
    if (!name) return;
    const existing = categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (existing.isActive === false) {
        setError(`La catégorie « ${existing.name} » est désactivée : réactivez-la dans Catégories de dépenses pour l'utiliser.`);
        return;
      }
      setForm((f) => ({ ...f, categoryId: existing.id }));
      return;
    }
    try {
      const created = await api.post<ExpenseCategory>("/expense-categories", { name });
      setCategories((prev) => [...prev, created]);
      setForm((f) => ({ ...f, categoryId: created.id }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur de création de la catégorie");
      throw e;
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      // Fichier vérifié avant de créer la dépense, pour ne pas la créer sans lui.
      const file = receiptFile ? await prepareReceiptFile(receiptFile) : null;
      const fileProblem = file ? receiptFileError(file) : null;
      if (fileProblem) {
        setError(fileProblem);
        return;
      }
      const created = await api.post<Expense>("/expenses", {
        categoryId: form.categoryId,
        locationId: form.locationId,
        amount: Number(form.amount),
        method: form.method,
        note: form.note || null,
        receiptNumber: form.receiptNumber || null,
        ...payeeFields(form.payee),
        ...(recurringLink
          ? { recurringExpenseId: recurringLink.id, recurringMonth: recurringLink.month, tzOffset: new Date().getTimezoneOffset() }
          : {}),
      });
      if (file) {
        const upload = new FormData();
        upload.set("file", file);
        try {
          await api.upload(`/expenses/${created.id}/receipt`, upload);
        } catch (e) {
          setError(
            `Dépense enregistrée, mais le justificatif n'a pas pu être joint (${
              e instanceof ApiError ? e.message : "erreur d'envoi"
            }) : ajoutez-le avec le trombone de sa ligne.`
          );
        }
      }
      if (created.approvalStatus === "PENDING") {
        setNotice(
          `Dépense enregistrée « à valider » : au-delà de ${formatAmount(approvalThreshold ?? 0)} Ar, un Admin ou un Modérateur doit la valider avant qu'elle compte.${
            created.method === "CASH" ? " Ne sortez pas l'argent de la caisse avant la validation." : ""
          }`
        );
      }
      setForm((prev) => ({ ...emptyForm, locationId: prev.locationId }));
      setRecurringLink(null);
      setReceiptFile(null);
      setReceiptInputKey((k) => k + 1);
      setPage(1);
      loadAuthors();
      setPayeeReload((n) => n + 1);
      await loadExpenses();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setCashReload((n) => n + 1);
      setSaving(false);
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Dépenses</h1>
          <HelpTooltip text="Enregistrez chaque sortie d'argent du cabinet. Une dépense en espèces est automatiquement déduite du montant théorique de la caisse à sa prochaine clôture ; une dépense par un autre moyen (virement, Mvola…) est seulement enregistrée pour le suivi comptable." />
        </div>
        <Button
          type="button"
          variant="secondary"
          data-tour="expense-export"
          onClick={handleExport}
          disabled={exporting || total === 0}
          title="Télécharge toutes les dépenses de la sélection (toutes les pages), ouvrable dans Excel ou LibreOffice"
        >
          {exporting ? "Export…" : "Exporter (CSV)"}
        </Button>
      </div>

      {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {isManager && pendingToReview > 0 && statusFilter !== "pending" && (
        <div
          data-tour="expense-pending"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <span>{plural(pendingToReview, "dépense")} de vendeur à valider.</span>
          <button
            type="button"
            onClick={() => setStatusFilter("pending")}
            className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
          >
            Voir les dépenses à valider
          </button>
        </div>
      )}
      {notice && (
        <p className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
          {notice}
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer" className="ml-3">
            ✕
          </button>
        </p>
      )}

      {dueRecurring.length > 0 && (
        <section
          data-tour="expense-recurring-due"
          aria-label="Dépenses récurrentes à enregistrer"
          className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-500/30 dark:bg-sky-500/10"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100">
              À enregistrer : {dueRecurring.length} dépense{dueRecurring.length > 1 ? "s" : ""} récurrente{dueRecurring.length > 1 ? "s" : ""}
            </h2>
            {isManager && (
              <Link to="/depenses/recurrentes" className="text-sm text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100">
                Gérer les dépenses récurrentes →
              </Link>
            )}
          </div>
          <ul className="divide-y divide-sky-100 dark:divide-sky-500/20">
            {dueRecurring.map((d) => {
              const active = recurringLink?.id === d.recurringExpenseId && recurringLink.month === d.month;
              return (
                <li key={`${d.recurringExpenseId}|${d.month}`} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-slate-700 dark:text-slate-300">
                    <span className="font-medium text-slate-900 dark:text-slate-100">{d.name}</span> —{" "}
                    <span className="capitalize">{monthLabel(d.month)}</span> · {formatAmount(d.amount)} Ar ·{" "}
                    {d.method === "CASH" ? "espèces" : "autre"} · {expenseLocationName(d.location)}
                    {d.overdue && (
                      <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                        En retard
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-3">
                    {isManager && (
                      <button
                        type="button"
                        onClick={() => skipRecurring(d)}
                        className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                      >
                        Ignorer ce mois
                      </button>
                    )}
                    <Button type="button" variant={active ? "primary" : "secondary"} onClick={() => startRecurring(d)}>
                      {active ? "Dans le formulaire ↓" : "Enregistrer"}
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <form data-tour="expense-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:grid-cols-2">
        {recurringLink && (
          <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900 sm:col-span-2 dark:bg-sky-500/10 dark:text-sky-100">
            <span>
              Dépense récurrente : <span className="font-medium">{recurringLink.name}</span> —{" "}
              <span className="capitalize">{monthLabel(recurringLink.month)}</span>. Vérifiez le montant avant d'enregistrer.
            </span>
            <button
              type="button"
              onClick={() => setRecurringLink(null)}
              className="text-sm underline hover:no-underline"
              title="Enregistrer une dépense ordinaire, sans la rattacher au rappel"
            >
              Détacher
            </button>
          </p>
        )}
        <Select
          label={
            <span className="inline-flex items-center gap-1.5">
              Catégorie
              <HelpTooltip text="Tapez le nom d'une catégorie existante pour la sélectionner. Si elle n'existe pas encore, tapez son nom puis cliquez sur « + Créer » pour l'ajouter directement, sans quitter ce formulaire." />
            </span>
          }
          required
          value={form.categoryId}
          onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
          onCreate={handleCreateCategory}
          createLabel={(q) => `+ Créer la catégorie « ${q} »`}
        >
          <option value="">Sélectionner…</option>
          {orderedCategories(categories, { onlyActive: true, keepId: form.categoryId }).map((c) => (
            <option key={c.id} value={c.id}>
              {categoryLabel(c)}
            </option>
          ))}
        </Select>
        <Select
          label="Emplacement"
          required
          value={form.locationId}
          onChange={(e) =>
            // Une dépense globale ne sort d'aucune caisse : paiement « Autre ».
            setForm({ ...form, locationId: e.target.value, method: e.target.value === GLOBAL_LOCATION ? "OTHER" : form.method })
          }
        >
          <option value="">Sélectionner…</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
          <option value={GLOBAL_LOCATION}>{GLOBAL_LOCATION_LABEL}</option>
        </Select>
        <AmountInput label="Montant" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            Mode de paiement
            <HelpTooltip text="« Espèces » : l'argent sort du tiroir de la caisse, qui doit être ouverte à cet emplacement ; la dépense y est rattachée et ne peut pas dépasser les espèces disponibles. « Autre » (virement, Mvola…) est seulement enregistré pour le suivi comptable, sans effet sur la caisse." />
          </label>
          <div className="flex gap-4 pt-1.5 text-sm text-slate-700 dark:text-slate-300">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="expenseMethod"
                checked={form.method === "CASH"}
                disabled={isGlobal}
                onChange={() => setForm({ ...form, method: "CASH" })}
              />
              <span className={isGlobal ? "text-slate-400 dark:text-slate-500" : ""}>Espèces</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="expenseMethod"
                checked={form.method === "OTHER"}
                onChange={() => setForm({ ...form, method: "OTHER" })}
              />
              Autre (virement, Mvola…)
            </label>
          </div>
          {isGlobal && (
            <p data-tour="expense-global" className="text-xs text-slate-500 dark:text-slate-400">
              Dépense globale : elle ne sort d'aucune caisse, elle se paie en « Autre ». Elle compte dans le total de tous les
              emplacements, pas dans celui d'un emplacement.
            </p>
          )}
          {isCash && !formNeedsApproval && cash?.open === true && (
            <p data-tour="expense-cash" className={`text-xs ${overCash ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>
              Espèces disponibles en caisse : {formatAmount(Math.max(0, cash.available))} Ar
              {overCash && " — montant supérieur, réglez par un autre moyen ou vérifiez la caisse."}
            </p>
          )}
        </div>
        {categoryBudget && (
          <p
            data-tour="expense-budget"
            className={`sm:col-span-2 text-xs ${
              formAmount > 0 && budgetOverflow > 0
                ? "rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            Budget « {categoryBudget.name} » ce mois-ci : {formatAmount(categoryBudget.spent)} / {formatAmount(categoryBudget.budget)} Ar
            dépensés
            {categoryBudget.pending > 0 ? ` (+ ${formatAmount(categoryBudget.pending)} Ar à valider)` : ""}.
            {formAmount > 0 &&
              budgetOverflow > 0 &&
              (categoryBudget.spent > categoryBudget.budget
                ? ` ⚠ Le budget est déjà dépassé : cette dépense le porterait à ${formatAmount(budgetOverflow)} Ar au-delà.`
                : ` ⚠ Cette dépense ferait dépasser le budget de ${formatAmount(budgetOverflow)} Ar.`)}
          </p>
        )}
        {formNeedsApproval && (
          <p
            data-tour="expense-approval"
            className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          >
            Au-delà de {formatAmount(approvalThreshold ?? 0)} Ar, la dépense devra être validée par un Admin ou un Modérateur et ne
            comptera qu'après validation.
            {isCash && " Ne sortez pas l'argent de la caisse avant la validation : il sera déduit à ce moment-là."}
          </p>
        )}
        {cashClosed && (
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <span>
              La caisse n'est pas ouverte{locationName ? ` pour « ${locationName} »` : ""}. Ouvrez-la pour payer en espèces, ou
              choisissez « Autre » pour un virement ou un Mvola.
            </span>
            <Link
              to="/caisse"
              className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
            >
              Ouvrir la caisse
            </Link>
          </div>
        )}
        <PayeeSelect value={form.payee} onChange={(payee) => setForm((f) => ({ ...f, payee }))} reloadKey={payeeReload} />
        <Input
          label="Note (optionnel)"
          className="sm:col-span-2"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
        />
        <Input
          label="N° de pièce (optionnel)"
          placeholder="Facture, reçu…"
          maxLength={100}
          value={form.receiptNumber}
          onChange={(e) => setForm({ ...form, receiptNumber: e.target.value })}
        />
        <div data-tour="expense-receipt" className="flex flex-col gap-1">
          <label htmlFor="expense-receipt-file" className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            Justificatif (optionnel)
            <HelpTooltip text="Photo ou PDF du reçu ou de la facture (10 Mo au maximum). Sur téléphone, vous pouvez prendre la photo directement. Une photo très lourde est réduite automatiquement. Vous pourrez aussi l'ajouter plus tard avec le trombone de la ligne." />
          </label>
          <input
            key={receiptInputKey}
            id="expense-receipt-file"
            type="file"
            accept={RECEIPT_ACCEPT}
            onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
            className="text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-900 hover:file:bg-slate-200 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-100 dark:hover:file:bg-slate-700"
          />
          {receiptFile && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {receiptFile.name} · {formatFileSize(receiptFile.size)}
            </p>
          )}
        </div>
        <div className="sm:col-span-2 flex justify-end">
          <Button type="submit" disabled={saving || cashClosed || overCash}>
            {saving ? "Enregistrement…" : "Enregistrer la dépense"}
          </Button>
        </div>
      </form>

      <div data-tour="expense-filters" className="flex flex-wrap items-end gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher par catégorie, bénéficiaire, note, n° de pièce…" className="max-w-sm" />
        <Input
          label={
            <span className="inline-flex items-center gap-1.5">
              Du
              <HelpTooltip text="Filtre les dépenses à partir de cette date incluse (date de la dépense). Laissez vide pour ne pas limiter le début de la période." />
            </span>
          }
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
        />
        <Input label="Au" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Catégorie
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={filterSelectClass}>
            <option value="">Toutes les catégories</option>
            {orderedCategories(categories).map((c) => (
              <option key={c.id} value={c.id}>
                {c.parentId ? `\u00a0\u00a0↳ ${c.name}` : c.name}
                {c.isActive === false ? " (désactivée)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Emplacement
          <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className={filterSelectClass}>
            <option value="">Tous les emplacements</option>
            {allLocations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
                {l.isActive ? "" : " (désactivé)"}
              </option>
            ))}
            <option value={GLOBAL_LOCATION}>Dépenses globales uniquement</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Mode de paiement
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as "" | "CASH" | "OTHER")}
            className={filterSelectClass}
          >
            <option value="">Tous les modes</option>
            <option value="CASH">Espèces</option>
            <option value="OTHER">Autre</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Auteur
          <select value={authorFilter} onChange={(e) => setAuthorFilter(e.target.value)} className={filterSelectClass}>
            <option value="">Tous les auteurs</option>
            {authors.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Justificatif
          <select
            value={receiptFilter}
            onChange={(e) => setReceiptFilter(e.target.value as "" | "with" | "without")}
            className={filterSelectClass}
          >
            <option value="">Avec ou sans</option>
            <option value="with">Avec fichier joint</option>
            <option value="without">Sans fichier joint</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-300">
          Statut
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} className={filterSelectClass}>
            {STATUS_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="pb-2 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            Réinitialiser les filtres
          </button>
        )}
      </div>

      {totals && (
        <section data-tour="expense-totals" aria-label="Totaux de la sélection" className="space-y-1">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <TotalTile label={hasFilters ? "Dépenses sélectionnées" : "Dépenses"} value={String(totals.count)} />
            <TotalTile label="Montant total" value={`${formatAmount(totals.amount)} Ar`} />
            <TotalTile label="Espèces" value={`${formatAmount(totals.cash)} Ar`} />
            <TotalTile label="Autre (virement, Mvola…)" value={`${formatAmount(totals.other)} Ar`} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sur toutes les pages de la sélection
            {totals.pendingCount > 0
              ? ` · ${plural(totals.pendingCount, "dépense")} à valider (${formatAmount(totals.pendingAmount)} Ar), non comptée${totals.pendingCount > 1 ? "s" : ""}`
              : ""}
            {totals.cancelledCount > 0
              ? ` · ${totals.cancelledCount} dépense${totals.cancelledCount > 1 ? "s" : ""} annulée${totals.cancelledCount > 1 ? "s" : ""} non comptée${totals.cancelledCount > 1 ? "s" : ""} dans les montants`
              : ""}
            {" · les refusées ne comptent pas"}
            {(totals.globalCount ?? 0) > 0
              ? ` · + ${formatAmount(totals.globalAmount ?? 0)} Ar de dépenses globales (${plural(totals.globalCount ?? 0, "dépense")}), non comptées ici`
              : ""}
          </p>
        </section>
      )}

      <TableContainer scrollKey={page}>
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Date</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Catégorie</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Bénéficiaire</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Emplacement</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Mode</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Note</th>
              <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Montant</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Par</th>
              <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Pièce</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {expenses.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                  {hasFilters ? "Aucune dépense ne correspond aux filtres" : "Aucune dépense. Utilisez le formulaire ci-dessus pour en enregistrer une."}
                </td>
              </tr>
            ) : (
              expenses.map((e) => (
                <tr
                  key={e.id}
                  className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                    e.cancelledAt || e.approvalStatus === "REJECTED" ? "opacity-50" : ""
                  }`}
                >
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                    {new Date(e.date).toLocaleString()}
                    {e.cancelledAt && (
                      <span
                        className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300"
                        title={`Annulée le ${new Date(e.cancelledAt).toLocaleString()}${e.cancelledBy ? ` par ${e.cancelledBy.name}` : ""}${
                          e.cancelReason ? ` : ${e.cancelReason}` : ""
                        }`}
                      >
                        Annulée
                      </span>
                    )}
                    {!e.cancelledAt && e.approvalStatus === "PENDING" && (
                      <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                        À valider
                      </span>
                    )}
                    {!e.cancelledAt && e.approvalStatus === "REJECTED" && (
                      <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300">
                        Refusée
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{categoryLabel(e.category)}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300" title={e.supplier ? "Fournisseur" : undefined}>
                    {payeeLabel(e) ?? "—"}
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{e.location ? e.location.name : <span className="italic text-slate-500 dark:text-slate-400">{GLOBAL_LOCATION_LABEL}</span>}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{e.method === "CASH" ? "Espèces" : "Autre"}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                    {e.note ?? "—"}
                    {e.cancelledAt && (
                      <span className="block text-xs text-red-600 dark:text-red-400">
                        Annulée{e.cancelledBy ? ` par ${e.cancelledBy.name}` : ""}
                        {e.cancelReason ? ` : ${e.cancelReason}` : ""}
                      </span>
                    )}
                    {e.approvalStatus === "REJECTED" && (
                      <span className="block text-xs text-red-600 dark:text-red-400">
                        Refusée{e.decidedBy ? ` par ${e.decidedBy.name}` : ""}
                        {e.decisionNote ? ` : ${e.decisionNote}` : ""}
                      </span>
                    )}
                    {e.approvalStatus === "APPROVED" && (
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        Validée{e.decidedBy ? ` par ${e.decidedBy.name}` : ""}
                        {e.decisionNote ? ` : ${e.decisionNote}` : ""}
                      </span>
                    )}
                  </td>
                  <td
                    className={`px-4 py-2 text-right font-medium text-slate-900 dark:text-slate-100 ${
                      e.cancelledAt || e.approvalStatus === "REJECTED" ? "line-through" : ""
                    }`}
                  >
                    {formatAmount(e.amount)} Ar
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{e.createdBy.name}</td>
                  <td className="px-4 py-2">
                    {e.receiptName || e.receiptNumber || canEditReceipt(e) ? (
                      <button
                        type="button"
                        data-tour="expense-receipt-open"
                        onClick={() => setReceiptTarget(e)}
                        title={e.receiptName ? `Voir le justificatif (${e.receiptName})` : canEditReceipt(e) ? "Joindre un justificatif" : "Aucun fichier joint"}
                        className={`inline-flex items-center gap-1 whitespace-nowrap text-sm ${
                          e.receiptName
                            ? "text-slate-900 hover:text-slate-600 dark:text-slate-100 dark:hover:text-slate-300"
                            : "text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
                        }`}
                      >
                        <PaperclipIcon className={`h-4 w-4 ${e.receiptName ? "" : "opacity-50"}`} />
                        {e.receiptNumber ?? (e.receiptName ? "Voir" : "")}
                        <span className="sr-only">{e.receiptName ? " (fichier joint)" : " (aucun fichier)"}</span>
                      </button>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">—</span>
                    )}
                  </td>
                  <td className="space-x-3 whitespace-nowrap px-4 py-2 text-right">
                    {isManager && !e.cancelledAt && e.approvalStatus === "PENDING" && (
                      <>
                        <button
                          type="button"
                          data-tour="expense-approve"
                          onClick={() => openDecision(e, "approve")}
                          className="text-sm font-medium text-emerald-700 hover:text-emerald-900 dark:text-emerald-400 dark:hover:text-emerald-300"
                        >
                          Valider
                        </button>
                        <button
                          type="button"
                          onClick={() => openDecision(e, "reject")}
                          className="text-sm text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                        >
                          Refuser
                        </button>
                      </>
                    )}
                    {canCancel(e) && (
                      <button
                        type="button"
                        data-tour="expense-cancel"
                        onClick={() => openCancel(e)}
                        className="text-sm text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                      >
                        Annuler
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />

      {receiptTarget && (
        <ReceiptModal
          expense={receiptTarget}
          canEdit={canEditReceipt(receiptTarget)}
          onClose={() => {
            setReceiptTarget(null);
            // Le filtre « avec / sans justificatif » peut ne plus correspondre.
            if (receiptFilter) loadExpenses().catch(() => undefined);
          }}
          onChanged={updateReceipt}
        />
      )}

      <Modal
        open={!!decisionTarget}
        onClose={() => setDecisionTarget(null)}
        title={decisionTarget?.decision === "reject" ? "Refuser la dépense" : "Valider la dépense"}
      >
        {decisionTarget && (
          <form onSubmit={confirmDecision} className="space-y-3 text-sm">
            <p>
              {categoryLabel(decisionTarget.expense.category)} —{" "}
              <span className="font-medium">{formatAmount(decisionTarget.expense.amount)} Ar</span> (
              {decisionTarget.expense.method === "CASH" ? "espèces" : "autre"}, {expenseLocationName(decisionTarget.expense.location)}), demandée par{" "}
              {decisionTarget.expense.createdBy.name}
              {payeeLabel(decisionTarget.expense) ? ` pour ${payeeLabel(decisionTarget.expense)}` : ""}.
            </p>
            {decisionTarget.expense.note && <p className="text-slate-500 dark:text-slate-400">Note : {decisionTarget.expense.note}</p>}
            <p className="text-slate-500 dark:text-slate-400">
              {decisionTarget.decision === "reject"
                ? "La dépense restera dans la liste, marquée « Refusée », et ne comptera pas."
                : decisionTarget.expense.method === "CASH"
                  ? `En espèces : la somme sort maintenant de la caisse de « ${expenseLocationName(decisionTarget.expense.location)} », qui doit être ouverte et contenir assez d'espèces. La dépense est datée d'aujourd'hui.`
                  : "La dépense comptera dès maintenant dans les dépenses et le tableau de bord."}
            </p>
            <Input
              label={decisionTarget.decision === "reject" ? "Motif du refus" : "Commentaire (optionnel)"}
              required={decisionTarget.decision === "reject"}
              autoFocus
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
            />
            {decisionError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-500/10 dark:text-red-300">{decisionError}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDecisionTarget(null)}>
                Retour
              </Button>
              <Button
                type="submit"
                variant={decisionTarget.decision === "reject" ? "danger" : "primary"}
                disabled={deciding || (decisionTarget.decision === "reject" && !decisionNote.trim())}
              >
                {deciding ? "…" : decisionTarget.decision === "reject" ? "Refuser la dépense" : "Valider la dépense"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!cancelTarget} onClose={() => setCancelTarget(null)} title="Annuler la dépense">
        {cancelTarget && (
          <form onSubmit={confirmCancel} className="space-y-3 text-sm">
            <p>
              {categoryLabel(cancelTarget.category)} — <span className="font-medium">{formatAmount(cancelTarget.amount)} Ar</span> (
              {cancelTarget.method === "CASH" ? "espèces" : "autre"}, {expenseLocationName(cancelTarget.location)}, {new Date(cancelTarget.date).toLocaleString()})
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              La dépense reste dans la liste, barrée, mais ne compte plus dans la caisse ni dans le tableau de bord. Si sa caisse est déjà
              clôturée, la clôture n'est pas modifiée. L'annulation est définitive.
            </p>
            <Input
              label="Motif"
              required
              autoFocus
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="ex. saisie en double, mauvais montant…"
            />
            {cancelError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-500/10 dark:text-red-300">{cancelError}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCancelTarget(null)}>
                Retour
              </Button>
              <Button type="submit" variant="danger" disabled={cancelling || !cancelReason.trim()}>
                {cancelling ? "Annulation…" : "Annuler la dépense"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function TotalTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
    </div>
  );
}

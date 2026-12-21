import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { CashSession, Client, Location, Product, Service } from "../lib/types";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { AmountInput } from "../components/ui/AmountInput";
import { Select } from "../components/ui/Select";
import { Modal } from "../components/ui/Modal";
import { PlusIcon, XIcon } from "../components/ui/icons";
import { IconButton } from "../components/ui/IconButton";
import { HelpTooltip } from "../components/ui/HelpTooltip";
import { formatAmount } from "../lib/format";
import { buildServiceOptions, buildSellOptions, type SellOption } from "../lib/sell-options";
import { WALK_IN_CLIENT_ID, isWalkInClient, walkInFirst } from "../lib/clients";
import { findClientWithPhone, looksLikePhone, phoneSearchKey } from "../lib/search";
import { clearCartDraft, loadCartDraft, saveCartDraft } from "../lib/cart-draft";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { findByBarcode, normalizeBarcode } from "../lib/barcode";
import { priceLine, discountSourceClass, discountSourceLabel, type ActivePromotion } from "../lib/pricing";

const emptyClientForm = { name: "", phone: "", email: "", address: "" };

// discountPercent : remise manuelle sur la ligne, en % (texte saisi).
type CartLine = { key: string; quantity: number; discountPercent?: string };

type LastSale = { id: string; total: number; amountPaid: number; change: number; clientName: string; ticketOpened: boolean };

const AUTO_TICKET_KEY = "univet-ticket-auto";

function ticketUrl(saleId: string): string {
  return `/ventes/${saleId}/ticket?imprimer=1`;
}

export function SalesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id;
  const { settings } = useSettings();
  // Remise manuelle maximale d'un vendeur (admin et modérateur : sans limite).
  const isSeller = user?.role === "SELLER";
  const sellerCap = settings?.sellerMaxDiscountPercent ?? 10;
  // Produits en promotion aujourd'hui à l'emplacement choisi.
  const [promotions, setPromotions] = useState<ActivePromotion[]>([]);
  // Brouillon restauré au chargement (nombre de lignes reprises), et garde pour
  // ne rien enregistrer avant cette restauration.
  const [restoredLines, setRestoredLines] = useState(0);
  // Vente qui vient d'être validée : récapitulatif avec ticket / nouvelle vente.
  const [lastSale, setLastSale] = useState<LastSale | null>(null);
  // Préférence (par navigateur) : ouvrir et imprimer le ticket dès la validation.
  const [autoTicket, setAutoTicket] = useState(() => localStorage.getItem(AUTO_TICKET_KEY) === "1");
  const draftReadyRef = useRef(false);
  // Lecture code-barres : texte en cours et retour affiché après chaque scan.
  const [scanCode, setScanCode] = useState("");
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationId, setLocationId] = useState("");
  const [clientId, setClientId] = useState("");
  const [animalId, setAnimalId] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  // Caisse ouverte à l'emplacement choisi : null = vérification en cours.
  const [cashOpen, setCashOpen] = useState<boolean | null>(null);
  // Créance du client choisi (null = client de passage, aucun client ou chargement).
  const [balance, setBalance] = useState<{ total: number; salesCount: number; oldestSaleAt: string | null } | null>(null);

  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [clientForm, setClientForm] = useState(emptyClientForm);
  const [clientSaving, setClientSaving] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  const [paymentMode, setPaymentMode] = useState<"full" | "partial" | "unpaid">("full");
  const [partialAmount, setPartialAmount] = useState("");
  // MIXED : une part en espèces et une part par un autre moyen (Mvola, carte…).
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "OTHER" | "MIXED">("CASH");
  const [otherPart, setOtherPart] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountValue, setDiscountValue] = useState("");
  const [discountMode, setDiscountMode] = useState<"amount" | "percent">("amount");
  const [discountReason, setDiscountReason] = useState("");

  useEffect(() => {
    Promise.all([
      api.get<Client[]>("/clients"),
      api.get<Product[]>("/products"),
      api.get<Location[]>("/locations"),
      // Catalogue des soins : non bloquant (la vente de produits reste possible).
      api.get<Service[]>("/services").catch(() => [] as Service[]),
    ])
      .then(([c, p, l, sv]) => {
        setClients(walkInFirst(c));
        // Par défaut : client de passage (vente au comptoir sans fiche).
        if (c.some((cl) => isWalkInClient(cl.id))) setClientId(WALK_IN_CLIENT_ID);
        const activeProducts = p.filter((pr) => pr.isActive);
        setProducts(activeProducts);
        setServices(sv);
        const activeLocations = l.filter((loc) => loc.isActive);
        setLocations(activeLocations);
        setLocationId(activeLocations[0]?.id ?? "");

        // Panier laissé en cours : on reprend ce qui existe encore (emplacement
        // actif, client, animal, produits toujours vendables à cet emplacement).
        const draft = userId ? loadCartDraft(userId) : null;
        if (draft && activeLocations.some((loc) => loc.id === draft.locationId)) {
          setLocationId(draft.locationId);
          const client = c.find((cl) => cl.id === draft.clientId);
          if (client) {
            setClientId(client.id);
            if (client.animals?.some((a) => a.id === draft.animalId)) setAnimalId(draft.animalId);
          }
          const keys = new Set([...buildSellOptions(activeProducts, draft.locationId), ...buildServiceOptions(sv)].map((o) => o.key));
          const lines = draft.cart.filter((line) => keys.has(line.key) && Number.isInteger(line.quantity) && line.quantity > 0);
          setCart(lines);
          setRestoredLines(lines.length);
          if (draft.discount?.open) {
            setDiscountOpen(true);
            setDiscountValue(draft.discount.value ?? "");
            setDiscountMode(draft.discount.mode === "percent" ? "percent" : "amount");
            setDiscountReason(draft.discount.reason ?? "");
          }
        }
        draftReadyRef.current = true;
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Erreur de chargement"))
      .finally(() => setLoading(false));
  }, [userId]);

  useEffect(() => {
    if (!locationId) {
      setPromotions([]);
      return;
    }
    let cancelled = false;
    api
      .get<ActivePromotion[]>(`/promotions/active?locationId=${encodeURIComponent(locationId)}&tzOffset=${new Date().getTimezoneOffset()}`)
      .then((items) => {
        if (!cancelled) setPromotions(items);
      })
      .catch(() => {
        // Aperçu seulement : le serveur applique de toute façon les promotions.
        if (!cancelled) setPromotions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [locationId]);

  // Enregistre le panier à chaque changement ; panier vide sans remise =
  // brouillon effacé.
  useEffect(() => {
    if (!userId || !draftReadyRef.current) return;
    if (cart.length === 0 && !discountOpen) {
      clearCartDraft(userId);
      return;
    }
    saveCartDraft(userId, {
      locationId,
      clientId,
      animalId,
      cart,
      discount: { open: discountOpen, value: discountValue, mode: discountMode, reason: discountReason },
    });
  }, [userId, locationId, clientId, animalId, cart, discountOpen, discountValue, discountMode, discountReason]);

  function clearCart() {
    if (cart.length > 0 && !window.confirm("Vider le panier ?")) return;
    setCart([]);
    setDiscountOpen(false);
    setDiscountValue("");
    setDiscountMode("amount");
    setDiscountReason("");
    setRestoredLines(0);
  }

  useEffect(() => {
    if (!locationId) {
      setCashOpen(null);
      return;
    }
    let cancelled = false;
    setCashOpen(null);
    api
      .get<CashSession[]>(`/cash-sessions?locationId=${encodeURIComponent(locationId)}&status=open`)
      .then((sessions) => {
        if (!cancelled) setCashOpen(sessions.length > 0);
      })
      .catch(() => {
        // En cas d'erreur, on laisse vendre : l'API refusera de toute façon si la caisse est fermée.
        if (!cancelled) setCashOpen(true);
      });
    return () => {
      cancelled = true;
    };
  }, [locationId]);

  useEffect(() => {
    setBalance(null);
    if (!clientId || isWalkInClient(clientId)) return;
    let cancelled = false;
    api
      .get<{ total: number; salesCount: number; oldestSaleAt: string | null }>(`/clients/${encodeURIComponent(clientId)}/balance`)
      .then((b) => {
        if (!cancelled) setBalance(b);
      })
      .catch(() => {
        // Information de confort : en cas d'erreur, la vente reste possible.
      });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  const productOptions = buildSellOptions(products, locationId);
  const serviceOptions = buildServiceOptions(services);
  const options = [...productOptions, ...serviceOptions];
  const locationName = locations.find((l) => l.id === locationId)?.name;

  function changeLocation(newLocationId: string) {
    setLocationId(newLocationId);
    setCart([]);
  }

  function addOption(key: string) {
    if (!key) return;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { key, quantity: 1 }];
    });
  }

  // Douchette : elle tape le code puis Entrée. Ajoute l'unité correspondante
  // (unité de stock ou unité de vente) au panier, ou une unité de plus.
  function handleScan(e: FormEvent) {
    e.preventDefault();
    const code = normalizeBarcode(scanCode);
    setScanCode("");
    if (!code) return;
    const match = findByBarcode(products, code);
    const option = match && options.find((o) => o.productId === match.product.id && (o.sellUnitId ?? null) === match.sellUnitId);
    if (!match || !option) {
      setScanFeedback({ ok: false, text: `Code ${code} inconnu : vérifiez le code ou cherchez le produit dans la liste.` });
      return;
    }
    const inCart = cart.find((l) => l.key === option.key)?.quantity ?? 0;
    if (inCart + 1 > option.maxQuantity) {
      setScanFeedback({
        ok: false,
        text: `${option.productName} (${option.unitLabel}) : stock vendable insuffisant (${option.maxQuantity}).`,
      });
      return;
    }
    addOption(option.key);
    setScanFeedback({ ok: true, text: `Ajouté : ${option.productName} (${option.unitLabel})${inCart > 0 ? ` — ${inCart + 1} au panier` : ""}` });
  }

  function updateQuantity(key: string, quantity: number) {
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, quantity } : l)));
  }

  function removeLine(key: string) {
    setCart((prev) => prev.filter((l) => l.key !== key));
  }

  function updateLineDiscount(key: string, value: string) {
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, discountPercent: value } : l)));
  }

  // Prix de chaque ligne : meilleure remise entre promotion, fidélité et remise manuelle.
  const selectedClient = clients.find((c) => c.id === clientId);
  const loyaltyPercent = Number(selectedClient?.loyaltyPercent ?? 0) || 0;
  function linePrice(line: CartLine, option: SellOption) {
    return priceLine(
      { promotions, loyaltyPercent },
      {
        productId: option.productId,
        sellUnitId: option.sellUnitId ?? null,
        listUnitPrice: option.unitPrice,
        manualPercent: Number(line.discountPercent) || 0,
      }
    );
  }
  const lineDiscountError = cart.some((l) => {
    const pct = Number(l.discountPercent) || 0;
    return pct < 0 || pct > 100 || (isSeller && pct > sellerCap);
  });
  const itemsTotal = cart.reduce((sum, line) => {
    const option = options.find((o) => o.key === line.key);
    return sum + (option ? linePrice(line, option).unitPrice * line.quantity : 0);
  }, 0);
  // Remise saisie en Ar ou en % de la somme des produits (arrondie à l'ariary).
  const discountInput = Number(discountValue) || 0;
  const discount = Math.max(0, discountMode === "percent" ? Math.round((itemsTotal * discountInput) / 100) : discountInput);
  const discountOverSellerCap = isSeller && discount > Math.round((itemsTotal * sellerCap) / 100);
  const discountTooHigh = discount > itemsTotal || (discountMode === "percent" && discountInput > 100) || discountOverSellerCap;
  const total = Math.max(0, itemsTotal - discount);

  const amountPaid =
    paymentMode === "full" ? total : paymentMode === "unpaid" ? 0 : Number(partialAmount) || 0;
  const remaining = total - amountPaid;
  const mixed = paymentMode !== "unpaid" && paymentMethod === "MIXED";
  const otherAmount = mixed ? Number(otherPart) || 0 : 0;
  // Part à encaisser en espèces : tout le montant payé, ou ce qui reste après la part « Autre ».
  const cashPart = paymentMethod === "CASH" ? amountPaid : mixed ? amountPaid - otherAmount : 0;
  const change =
    paymentMode === "full" && paymentMethod !== "OTHER" && cashReceived ? Math.max(0, Number(cashReceived) - cashPart) : 0;

  async function handleSubmit() {
    if (!clientId || !locationId || cart.length === 0) return;
    if (discountTooHigh) {
      setError(
        discountOverSellerCap
          ? `Un vendeur peut accorder au plus ${sellerCap} % de remise sur la vente`
          : "La remise ne peut pas dépasser le montant des produits"
      );
      return;
    }
    if (lineDiscountError) {
      setError(isSeller ? `Remise par produit : entre 0 et ${sellerCap} % pour un vendeur` : "Remise par produit : entre 0 et 100 %");
      return;
    }
    if (paymentMode === "partial" && (amountPaid <= 0 || amountPaid >= total)) {
      setError("Le montant payé partiel doit être compris entre 0 et le total (exclus)");
      return;
    }
    if (mixed && (otherAmount <= 0 || otherAmount >= amountPaid)) {
      setError("En paiement mixte, la part « Autre » doit être comprise entre 0 et le montant payé (exclus)");
      return;
    }
    if (paymentMode === "full" && paymentMethod !== "OTHER" && cashReceived && Number(cashReceived) < cashPart) {
      setError(mixed ? "Le montant reçu ne peut pas être inférieur à la part en espèces" : "Le montant reçu ne peut pas être inférieur au total");
      return;
    }
    if (
      paymentMode !== "full" &&
      balance &&
      balance.total > 0 &&
      !window.confirm(
        `Ce client doit déjà ${formatAmount(balance.total)} Ar. Enregistrer quand même cette vente avec un reste dû de ${formatAmount(remaining)} Ar (total dû : ${formatAmount(balance.total + remaining)} Ar) ?`
      )
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    // Onglet du ticket ouvert tout de suite (pendant le clic) pour ne pas être
    // bloqué par le navigateur, puis dirigé vers le ticket une fois la vente créée.
    const ticketWindow = autoTicket ? window.open("about:blank", "_blank") : null;
    try {
      const sale = await api.post<{ id: string }>("/sales", {
        clientId,
        animalId: animalId || undefined,
        locationId,
        discountAmount: discount > 0 ? discount : undefined,
        discountReason: discount > 0 && discountReason.trim() ? discountReason.trim() : undefined,
        ...(mixed
          ? {
              payments: [
                {
                  method: "CASH",
                  amount: cashPart,
                  cashReceived: paymentMode === "full" && cashReceived ? Number(cashReceived) : undefined,
                },
                { method: "OTHER", amount: otherAmount },
              ],
            }
          : {
              amountPaid,
              method: paymentMode !== "unpaid" ? paymentMethod : undefined,
              cashReceived:
                paymentMode === "full" && paymentMethod === "CASH" && cashReceived ? Number(cashReceived) : undefined,
            }),
        tzOffset: new Date().getTimezoneOffset(),
        items: cart.map((l) => {
          const option = options.find((o) => o.key === l.key)!;
          const discountPercent = Number(l.discountPercent) || 0;
          return {
            ...(option.serviceId ? { serviceId: option.serviceId } : { productId: option.productId, sellUnitId: option.sellUnitId }),
            quantity: l.quantity,
            discountPercent: discountPercent > 0 ? discountPercent : undefined,
          };
        }),
      });
      if (userId) clearCartDraft(userId);
      if (ticketWindow) ticketWindow.location.href = ticketUrl(sale.id);
      setLastSale({
        id: sale.id,
        total,
        amountPaid,
        change,
        clientName: isWalkInClient(clientId) ? "Client de passage" : (clients.find((c) => c.id === clientId)?.name ?? ""),
        ticketOpened: !!ticketWindow,
      });
      setCart([]);
      setAnimalId("");
      setDiscountOpen(false);
      setDiscountValue("");
      setDiscountMode("amount");
      setDiscountReason("");
      setPaymentMode("full");
      setPartialAmount("");
      setPaymentMethod("CASH");
      setOtherPart("");
      setCashReceived("");
      // Stock à jour pour la vente suivante.
      api
        .get<Product[]>("/products")
        .then((p) => setProducts(p.filter((pr) => pr.isActive)))
        .catch(() => {});
    } catch (e) {
      ticketWindow?.close();
      setError(e instanceof ApiError ? e.message : "Erreur lors de la vente");
    } finally {
      setSaving(false);
    }
  }

  // Nouvelle vente : client de passage par défaut, curseur sur la recherche de produit.
  function startNewSale() {
    setLastSale(null);
    if (clients.some((c) => isWalkInClient(c.id))) setClientId(WALK_IN_CLIENT_ID);
    else setClientId("");
    setAnimalId("");
    window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-tour="sale-product"] input')?.focus(), 50);
  }

  function toggleAutoTicket(value: boolean) {
    setAutoTicket(value);
    localStorage.setItem(AUTO_TICKET_KEY, value ? "1" : "0");
  }

  const walkIn = isWalkInClient(clientId);
  const clientAnimals = clients.find((c) => c.id === clientId)?.animals ?? [];
  const duplicateClient = clientModalOpen
    ? findClientWithPhone(clients.filter((c) => !isWalkInClient(c.id)), clientForm.phone)
    : undefined;

  // Un reste dû doit être rattaché à un vrai client : passer au client de
  // passage remet le paiement sur « Payé intégralement ».
  function changeClient(newClientId: string) {
    setClientId(newClientId);
    // Un seul animal : choisi d'office ; sinon à préciser (facultatif).
    const animals = clients.find((c) => c.id === newClientId)?.animals ?? [];
    setAnimalId(animals.length === 1 ? animals[0].id : "");
    if (isWalkInClient(newClientId)) setPaymentMode("full");
  }

  // Depuis la recherche du client, ce qui a été tapé pré-remplit le nom ou le
  // téléphone de la nouvelle fiche.
  function openClientModal(prefill = "") {
    const query = prefill.trim();
    setClientForm(looksLikePhone(query) ? { ...emptyClientForm, phone: query } : { ...emptyClientForm, name: query });
    setClientError(null);
    setClientModalOpen(true);
  }

  async function handleCreateClient(e: FormEvent) {
    e.preventDefault();
    setClientSaving(true);
    setClientError(null);
    try {
      const newClient = await api.post<Client>("/clients", {
        ...clientForm,
        email: clientForm.email || null,
        address: clientForm.address || null,
      });
      setClients((prev) => walkInFirst([...prev, newClient]));
      setClientId(newClient.id);
      setAnimalId("");
      setClientModalOpen(false);
    } catch (e) {
      setClientError(e instanceof ApiError ? e.message : "Erreur d'enregistrement");
    } finally {
      setClientSaving(false);
    }
  }

  if (loading) return <p className="text-slate-400 dark:text-slate-500">Chargement…</p>;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Point de vente</h1>
          <HelpTooltip text="Choisissez l'emplacement (sa caisse doit être ouverte), ajoutez des produits au panier, sélectionnez le client puis le mode de paiement. Le stock affiché est celui de l'emplacement choisi." />
        </div>
        <div data-tour="sale-location">
          <Select
            label={
              <span className="inline-flex items-center gap-1.5">
                Emplacement
                <HelpTooltip text="Détermine le stock disponible affiché ci-dessous et l'emplacement d'où le produit sera vendu. Changer d'emplacement vide le panier." />
              </span>
            }
            required
            value={locationId}
            onChange={(e) => changeLocation(e.target.value)}
          >
            <option value="">Sélectionner…</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </div>
        {cashOpen === false && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <span>
              La caisse n'est pas ouverte{locationName ? ` pour « ${locationName} »` : ""}. Ouvrez-la avec le fond de caisse avant
              de vendre.
            </span>
            <Link
              to="/caisse"
              className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
            >
              Ouvrir la caisse
            </Link>
          </div>
        )}
        <form data-tour="sale-scan" onSubmit={handleScan} className="space-y-1">
          <Input
            label={
              <span className="inline-flex items-center gap-1.5">
                Scanner un code-barres
                <HelpTooltip text="Cliquez dans ce champ puis scannez l'emballage avec la douchette : le produit est ajouté au panier (une unité de plus à chaque scan). Le code d'une boîte ajoute la boîte. Vous pouvez aussi taper le code puis Entrée." />
              </span>
            }
            value={scanCode}
            onChange={(e) => setScanCode(e.target.value)}
            placeholder="Scannez ici…"
            inputMode="numeric"
            autoComplete="off"
            disabled={!locationId || cashOpen !== true}
          />
          {scanFeedback && (
            <p role="status" className={`text-sm ${scanFeedback.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
              {scanFeedback.text}
            </p>
          )}
        </form>
        <div data-tour="sale-product">
          <Select
            label={
              <span className="inline-flex items-center gap-1.5">
                Ajouter un produit
                <HelpTooltip text="Le stock vendable à cet emplacement est indiqué entre parenthèses. Les lots périmés ne sont pas comptés : ils ne peuvent pas être vendus. Un produit sans stock vendable apparaît grisé et ne peut pas être ajouté." />
              </span>
            }
            value=""
            onChange={(e) => addOption(e.target.value)}
            disabled={!locationId || cashOpen !== true}
          >
            <option value="">Ajouter un produit…</option>
            {productOptions.map((o) => (
              <option key={o.key} value={o.key} disabled={o.maxQuantity <= 0} data-search={o.barcode ?? undefined}>
                {o.productName} — {formatAmount(o.unitPrice)} Ar ({o.unitLabel}, stock: {o.maxQuantity}
                {o.expiredQuantity > 0 ? `, ${o.expiredQuantity} périmé non vendable` : ""})
              </option>
            ))}
          </Select>
        </div>
        {serviceOptions.length > 0 && (
          <div data-tour="sale-service">
            <Select
              label={
                <span className="inline-flex items-center gap-1.5">
                  Ajouter un soin
                  <HelpTooltip text="Consultation, vaccination, chirurgie, hospitalisation… Les soins du catalogue se vendent dans la même vente que les produits, sans stock. La remise fidélité et la remise manuelle s'appliquent comme pour un produit ; les promotions ne portent que sur les produits." />
                </span>
              }
              value=""
              onChange={(e) => addOption(e.target.value)}
              disabled={!locationId || cashOpen !== true}
            >
              <option value="">Ajouter un soin…</option>
              {serviceOptions.map((o) => (
                <option key={o.key} value={o.key} data-search={o.category ?? undefined}>
                  {o.productName} — {formatAmount(o.unitPrice)} Ar / {o.unitLabel}
                  {o.category ? ` (${o.category})` : ""}
                </option>
              ))}
            </Select>
          </div>
        )}

        {restoredLines > 0 && cart.length > 0 && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200"
          >
            <span>
              Panier en cours repris ({restoredLines} ligne{restoredLines > 1 ? "s" : ""}). Les prix et le stock sont ceux d'aujourd'hui.
            </span>
            <button type="button" onClick={() => setRestoredLines(0)} className="font-medium underline hover:no-underline">
              OK
            </button>
          </div>
        )}
        {cart.length > 0 && (
          <div className="-mb-2 flex justify-end">
            <button
              type="button"
              onClick={clearCart}
              className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Vider le panier
            </button>
          </div>
        )}

        <div data-tour="table" className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950">
              <tr>
                <th className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">Produit / soin</th>
                <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">PU</th>
                <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Qté</th>
                <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    Remise
                    <HelpTooltip
                      text={`Remise en % sur ce produit${isSeller ? ` (au plus ${sellerCap} % pour un vendeur)` : ""}. Si une promotion ou la remise fidélité du client est plus avantageuse, c'est elle qui s'applique : les remises ne se cumulent pas.`}
                    />
                  </span>
                </th>
                <th className="px-4 py-2 text-right font-medium text-slate-600 dark:text-slate-400">Sous-total</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {cart.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">
                    Panier vide
                  </td>
                </tr>
              ) : (
                cart.map((line) => {
                  const option = options.find((o) => o.key === line.key);
                  if (!option) return null;
                  const price = linePrice(line, option);
                  const lineDiscount = Number(line.discountPercent) || 0;
                  const lineDiscountBad = lineDiscount < 0 || lineDiscount > 100 || (isSeller && lineDiscount > sellerCap);
                  return (
                    <tr key={line.key} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                        {option.serviceId && (
                          <span className="mr-1.5 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 dark:bg-teal-500/10 dark:text-teal-300">Soin</span>
                        )}
                        {option.productName} <span className="text-xs text-slate-400 dark:text-slate-500">({option.unitLabel})</span>
                        {price.source && (
                          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${discountSourceClass[price.source]}`} title={price.label ?? undefined}>
                            {price.source === "PROMOTION" ? `${discountSourceLabel.PROMOTION} : ${price.label}` : discountSourceLabel[price.source]}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right text-slate-700 dark:text-slate-300">
                        {price.unitPrice < option.unitPrice && (
                          <span className="mr-1 text-xs text-slate-400 line-through dark:text-slate-500">{formatAmount(option.unitPrice)}</span>
                        )}
                        {formatAmount(price.unitPrice)}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <input
                          type="number"
                          min="1"
                          max={option.maxQuantity}
                          value={line.quantity}
                          onChange={(e) => updateQuantity(line.key, Number(e.target.value))}
                          className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right text-sm text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="px-4 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          max={isSeller ? sellerCap : 100}
                          step="1"
                          inputMode="decimal"
                          placeholder="0"
                          aria-label={`Remise en % sur ${option.productName}`}
                          aria-invalid={lineDiscountBad}
                          value={line.discountPercent ?? ""}
                          onChange={(e) => updateLineDiscount(line.key, e.target.value)}
                          className={`w-16 rounded border bg-white px-2 py-1 text-right text-sm text-slate-900 dark:bg-slate-900 dark:text-slate-100 ${
                            lineDiscountBad ? "border-red-500" : "border-slate-300 dark:border-slate-700"
                          }`}
                        />
                        <span className="ml-1 text-xs text-slate-400">%</span>
                      </td>
                      <td className="px-4 py-2 text-right text-slate-700 dark:text-slate-300">
                        {formatAmount(price.unitPrice * line.quantity)}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-center justify-end">
                          <IconButton label="Retirer du panier" variant="danger" onClick={() => removeLine(line.key)}>
                            <XIcon />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-4">
        <div data-tour="sale-client" className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100">Client</h2>
            <button
              type="button"
              onClick={() => openClientModal()}
              className="flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Nouveau client
            </button>
          </div>
          <Select
            label="Client"
            required
            value={clientId}
            onChange={(e) => changeClient(e.target.value)}
            placeholder="Nom ou téléphone…"
            onCreate={(query) => openClientModal(query)}
            createLabel={(query) => (looksLikePhone(query) ? `+ Nouveau client au ${query}` : `+ Nouveau client « ${query} »`)}
          >
            <option value="">Sélectionner…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id} data-search={isWalkInClient(c.id) ? undefined : phoneSearchKey(c.phone)}>
                {isWalkInClient(c.id) ? "Client de passage (sans fiche)" : `${c.name} — ${c.phone}`}
              </option>
            ))}
          </Select>
          {loyaltyPercent > 0 && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
              <p className="font-medium">Client fidèle : {loyaltyPercent} % de remise</p>
              <p className="text-xs">Appliquée automatiquement sur chaque produit, sauf si une promotion est plus avantageuse.</p>
            </div>
          )}
          {clientAnimals.length > 0 && (
            <Select label="Animal concerné (facultatif)" value={animalId} onChange={(e) => setAnimalId(e.target.value)}>
              <option value="">Aucun en particulier</option>
              {clientAnimals.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — {a.species}
                  {a.breed ? ` (${a.breed})` : ""}
                </option>
              ))}
            </Select>
          )}
          {cart.some((l) => l.key.startsWith("service:")) && (
            <p data-tour="sale-animal-care" className="text-xs text-slate-500 dark:text-slate-400">
              {animalId
                ? "Les soins de cette vente seront ajoutés à l'historique de soins de l'animal choisi."
                : clientAnimals.length > 0
                  ? "Choisissez l'animal concerné pour ajouter les soins de cette vente à son historique de soins."
                  : "Pour garder un historique de soins, enregistrez l'animal sur la fiche du client puis choisissez-le dans la vente."}
            </p>
          )}
          {balance &&
            (balance.total > 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <p className="font-medium">Doit déjà {formatAmount(balance.total)} Ar</p>
                <p className="text-xs">
                  sur {balance.salesCount} vente{balance.salesCount > 1 ? "s" : ""}
                  {balance.oldestSaleAt && `, la plus ancienne le ${new Date(balance.oldestSaleAt).toLocaleDateString()}`} ·{" "}
                  <Link to={`/clients/${clientId}`} className="underline hover:no-underline">
                    voir la fiche
                  </Link>
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">Aucune somme due par ce client.</p>
            ))}
        </div>

        <div data-tour="sale-payment" className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          {discount > 0 && (
            <>
              <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
                <span>Produits</span>
                <span>{formatAmount(itemsTotal)} Ar</span>
              </div>
              <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
                <span>Remise{discountMode === "percent" && discountInput > 0 ? ` (${discountInput} %)` : ""}</span>
                <span>− {formatAmount(discount)} Ar</span>
              </div>
            </>
          )}
          <div className="flex items-center justify-between text-lg font-semibold text-slate-900 dark:text-slate-100">
            <span>Total</span>
            <span>{formatAmount(total)} Ar</span>
          </div>

          {!discountOpen ? (
            <button
              type="button"
              data-tour="sale-discount"
              onClick={() => setDiscountOpen(true)}
              disabled={cart.length === 0}
              className="text-sm text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-100"
            >
              + Accorder une remise
            </button>
          ) : (
            <div data-tour="sale-discount" className="space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label="Remise"
                    type="number"
                    min={0}
                    step={discountMode === "percent" ? 1 : "any"}
                    inputMode="decimal"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                  />
                </div>
                <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm dark:border-slate-700" role="group" aria-label="Type de remise">
                  {(["amount", "percent"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={discountMode === mode}
                      onClick={() => setDiscountMode(mode)}
                      className={`px-3 py-2 ${
                        discountMode === mode
                          ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                          : "bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      }`}
                    >
                      {mode === "amount" ? "Ar" : "%"}
                    </button>
                  ))}
                </div>
              </div>
              {discountTooHigh && (
                <p className="text-sm text-red-600 dark:text-red-400">
                  {discountOverSellerCap
                    ? `Un vendeur peut accorder au plus ${sellerCap} % de remise sur la vente.`
                    : "La remise ne peut pas dépasser le montant des produits."}
                </p>
              )}
              <Input label="Motif (facultatif)" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} placeholder="Client fidèle, geste commercial…" />
              <button
                type="button"
                onClick={() => {
                  setDiscountOpen(false);
                  setDiscountValue("");
                  setDiscountMode("amount");
                  setDiscountReason("");
                }}
                className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                Retirer la remise
              </button>
            </div>
          )}

          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
              Paiement
              <HelpTooltip text="« Payé intégralement » = vente réglée maintenant. « Paiement partiel » = le client paie une partie, le reste reste dû et pourra être encaissé plus tard depuis l'historique des ventes. « À crédit » = rien n'est payé maintenant." />
            </label>
            <div className="flex flex-col gap-1.5 text-sm text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="paymentMode"
                  checked={paymentMode === "full"}
                  onChange={() => setPaymentMode("full")}
                />
                Payé intégralement
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="paymentMode"
                  checked={paymentMode === "partial"}
                  onChange={() => setPaymentMode("partial")}
                  disabled={walkIn}
                />
                Paiement partiel (reste dû)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="paymentMode"
                  checked={paymentMode === "unpaid"}
                  onChange={() => setPaymentMode("unpaid")}
                  disabled={walkIn}
                />
                Client sans porte-monnaie — à crédit
              </label>
            </div>
            {walkIn && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Le client de passage paie intégralement. Pour une vente à crédit ou partielle, choisissez ou créez le client.
              </p>
            )}
            {paymentMode === "partial" && (
              <AmountInput
                label="Montant payé maintenant"
                value={partialAmount}
                onChange={(e) => setPartialAmount(e.target.value)}
              />
            )}
            {paymentMode !== "full" && (
              <p className="text-sm text-amber-600 dark:text-amber-400">Reste à payer : {formatAmount(remaining)} Ar</p>
            )}
            {paymentMode !== "full" && balance && balance.total > 0 && (
              <p className="text-sm font-medium text-red-600 dark:text-red-400">
                Attention : ce client doit déjà {formatAmount(balance.total)} Ar. Après cette vente, il devra{" "}
                {formatAmount(balance.total + remaining)} Ar.
              </p>
            )}
            {paymentMode !== "unpaid" && (
              <div className="flex gap-4 text-sm text-slate-700 dark:text-slate-300">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === "CASH"}
                    onChange={() => setPaymentMethod("CASH")}
                  />
                  Espèces
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === "OTHER"}
                    onChange={() => setPaymentMethod("OTHER")}
                  />
                  Autre (Mvola, carte…)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === "MIXED"}
                    onChange={() => setPaymentMethod("MIXED")}
                  />
                  Mixte
                </label>
              </div>
            )}
            {mixed && (
              <div className="space-y-1">
                <AmountInput
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      Part payée par Autre (Mvola, carte…)
                      <HelpTooltip text="Le client paie une partie par Mvola, carte… et le reste en espèces. Saisissez la part « Autre » : la part en espèces est calculée." />
                    </span>
                  }
                  value={otherPart}
                  onChange={(e) => setOtherPart(e.target.value)}
                />
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Part en espèces : <span className="font-medium text-slate-900 dark:text-slate-100">{formatAmount(Math.max(0, cashPart))} Ar</span>
                </p>
              </div>
            )}
            {paymentMode === "full" && (
              <>
                {paymentMethod !== "OTHER" && (
                  <AmountInput
                    label={
                      <span className="inline-flex items-center gap-1.5">
                        Montant reçu (espèces)
                        <HelpTooltip text="Ce que le client vous donne en billets/pièces. S'il donne plus que la part en espèces, l'application calcule automatiquement le rendu à lui remettre." />
                      </span>
                    }
                    placeholder={String(Math.max(0, cashPart))}
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                  />
                )}
                {change > 0 && (
                  <p className="text-sm text-green-600 dark:text-green-400">Rendu à remettre : {formatAmount(change)} Ar</p>
                )}
              </>
            )}
          </div>

          {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
          <Button className="w-full" onClick={handleSubmit} disabled={saving || !clientId || !locationId || cart.length === 0 || cashOpen !== true || discountTooHigh || lineDiscountError}>
            {saving ? "Validation…" : "Valider la vente"}
          </Button>
        </div>
      </div>

      <Modal open={!!lastSale} onClose={startNewSale} title="Vente enregistrée">
        {lastSale && (
          <div className="space-y-4">
            <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-950 dark:text-slate-300">
              {lastSale.clientName && <p>{lastSale.clientName}</p>}
              <p className="flex justify-between text-base font-semibold text-slate-900 dark:text-slate-100">
                <span>Total</span>
                <span>{formatAmount(lastSale.total)} Ar</span>
              </p>
              <p className="flex justify-between">
                <span>Payé</span>
                <span>{formatAmount(lastSale.amountPaid)} Ar</span>
              </p>
              {lastSale.total - lastSale.amountPaid > 0 && (
                <p className="flex justify-between font-medium text-amber-700 dark:text-amber-300">
                  <span>Reste dû</span>
                  <span>{formatAmount(lastSale.total - lastSale.amountPaid)} Ar</span>
                </p>
              )}
              {lastSale.change > 0 && (
                <p className="flex justify-between font-semibold text-green-700 dark:text-green-400">
                  <span>Rendu à remettre</span>
                  <span>{formatAmount(lastSale.change)} Ar</span>
                </p>
              )}
            </div>
            {lastSale.ticketOpened && (
              <p className="text-xs text-slate-500 dark:text-slate-400">Le ticket s'est ouvert dans un nouvel onglet pour impression.</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" onClick={() => window.open(ticketUrl(lastSale.id), "_blank")}>
                Imprimer le ticket
              </Button>
              <Button type="button" variant="secondary" onClick={() => window.open(`/ventes/${lastSale.id}/imprimer`, "_blank")}>
                Facture
              </Button>
            </div>
            <Button type="button" className="w-full" onClick={startNewSale} autoFocus>
              Nouvelle vente
            </Button>
            <div className="flex items-center justify-between gap-3 text-sm">
              <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                <input type="checkbox" checked={autoTicket} onChange={(e) => toggleAutoTicket(e.target.checked)} />
                Imprimer le ticket automatiquement
              </label>
              <button
                type="button"
                onClick={() => navigate(`/historique-ventes?sale=${lastSale.id}`)}
                className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                Voir dans l'historique
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={clientModalOpen} onClose={() => setClientModalOpen(false)} title="Nouveau client">
        <form onSubmit={handleCreateClient} className="space-y-3">
          {clientError && (
            <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{clientError}</p>
          )}
          <Input
            label="Nom"
            required
            value={clientForm.name}
            onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
          />
          <Input
            label="Téléphone"
            required
            value={clientForm.phone}
            onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })}
          />
          {duplicateClient && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              Ce numéro est déjà celui de <span className="font-medium">{duplicateClient.name}</span>.{" "}
              <button
                type="button"
                className="font-medium underline hover:no-underline"
                onClick={() => {
                  changeClient(duplicateClient.id);
                  setClientModalOpen(false);
                }}
              >
                Choisir ce client
              </button>
            </div>
          )}
          <Input
            label="Email"
            type="email"
            value={clientForm.email}
            onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })}
          />
          <Input
            label="Adresse"
            value={clientForm.address}
            onChange={(e) => setClientForm({ ...clientForm, address: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setClientModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={clientSaving}>
              {clientSaving ? "Enregistrement…" : "Créer et sélectionner"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

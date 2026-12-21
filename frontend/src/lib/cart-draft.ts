// Panier en cours du point de vente, conservé dans le navigateur (par
// utilisateur) pour ne pas le perdre en changeant de page, en rechargeant ou
// après une déconnexion pour inactivité. Les prix ne sont pas enregistrés :
// ils sont recalculés au retour. Un brouillon de plus de 24 h est ignoré.

export type CartDraft = {
  locationId: string;
  clientId: string;
  animalId: string;
  cart: { key: string; quantity: number; discountPercent?: string }[];
  discount: { open: boolean; value: string; mode: "amount" | "percent"; reason: string };
  savedAt: number;
};

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function storageKey(userId: string): string {
  return `univet-panier-${userId}`;
}

export function loadCartDraft(userId: string): CartDraft | null {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as CartDraft;
    if (!draft || !Array.isArray(draft.cart) || typeof draft.savedAt !== "number" || Date.now() - draft.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(storageKey(userId));
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export function saveCartDraft(userId: string, draft: Omit<CartDraft, "savedAt">): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // stockage plein ou désactivé : le panier n'est simplement pas conservé
  }
}

export function clearCartDraft(userId: string): void {
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {
    // rien à faire
  }
}

import type { Client } from "./types";

// Client générique pour les ventes au comptoir sans fiche (même identifiant que
// côté serveur). Une vente à ce client doit être payée intégralement.
export const WALK_IN_CLIENT_ID = "walk-in-client";

export function isWalkInClient(clientId: string | null | undefined): boolean {
  return clientId === WALK_IN_CLIENT_ID;
}

// Le client de passage en tête de liste, les autres par ordre alphabétique.
export function walkInFirst<T extends Pick<Client, "id">>(clients: T[]): T[] {
  return [...clients].sort((a, b) => Number(isWalkInClient(b.id)) - Number(isWalkInClient(a.id)));
}

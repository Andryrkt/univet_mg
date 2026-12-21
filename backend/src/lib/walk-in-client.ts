import { ApiError } from "@/lib/api-helpers";

// Client générique « Client de passage », créé par migration, utilisé pour les
// ventes au comptoir sans fiche client. Une vente à ce client doit être payée
// intégralement : un reste dû doit toujours être rattaché à un vrai client.
export const WALK_IN_CLIENT_ID = "walk-in-client";

export function assertNotWalkInClient(clientId: string, action: string): void {
  if (clientId === WALK_IN_CLIENT_ID) {
    throw new ApiError(400, `Le « Client de passage » est un client générique : impossible de ${action}.`);
  }
}

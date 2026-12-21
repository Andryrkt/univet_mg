// Dépenses globales : sans emplacement, pour tous les emplacements
// (honoraires, assurance, abonnements…), payées en « Autre » seulement.

// Valeur du formulaire et du filtre « emplacement » pour une dépense globale.
export const GLOBAL_LOCATION = "global";

export const GLOBAL_LOCATION_LABEL = "Global (tous les emplacements)";

export function expenseLocationName(location: { name: string } | null | undefined): string {
  return location?.name ?? GLOBAL_LOCATION_LABEL;
}

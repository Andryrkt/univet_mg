// Bénéficiaire d'une dépense dans les formulaires : "" (aucun),
// "s:<id fournisseur>" ou "t:<nom libre>".

export function payeeValue(supplierId: string | null | undefined, payeeName: string | null | undefined): string {
  if (supplierId) return `s:${supplierId}`;
  if (payeeName) return `t:${payeeName}`;
  return "";
}

// Champs envoyés à l'API pour une valeur du sélecteur.
export function payeeFields(value: string): { supplierId: string | null; payeeName: string | null } {
  return {
    supplierId: value.startsWith("s:") ? value.slice(2) : null,
    payeeName: value.startsWith("t:") ? value.slice(2) : null,
  };
}

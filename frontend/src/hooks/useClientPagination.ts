import { useEffect, useState } from "react";

export const CLIENT_PAGE_SIZE = 20;

// Pagination côté navigateur pour les listes chargées en entier (et filtrées par la recherche).
// Revient à la page 1 quand resetKey change (ex. le texte recherché).
export function useClientPagination<T>(items: T[], resetKey?: unknown, pageSize = CLIENT_PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  // Après une suppression, la page courante peut ne plus exister
  const current = Math.min(page, totalPages);
  const pageItems = items.slice((current - 1) * pageSize, current * pageSize);

  return { page: current, setPage, total, totalPages, pageItems };
}

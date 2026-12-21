import type { ExpenseCategory } from "./types";

// « Principale › Sous-catégorie », ou le nom seul pour une catégorie principale.
export function categoryLabel(category: { name: string; parent?: { name: string } | null }): string {
  return category.parent ? `${category.parent.name} › ${category.name}` : category.name;
}

// Catégories principales par ordre alphabétique, chacune suivie de ses
// sous-catégories. `onlyActive` : pour une nouvelle dépense (garde `keepId`,
// la valeur déjà choisie, même désactivée).
export function orderedCategories<T extends ExpenseCategory>(list: T[], options: { onlyActive?: boolean; keepId?: string } = {}): T[] {
  const visible = options.onlyActive ? list.filter((c) => c.isActive !== false || c.id === options.keepId) : list;
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "fr");
  const roots = visible.filter((c) => !c.parentId || !visible.some((p) => p.id === c.parentId)).sort(byName);
  return roots.flatMap((root) => [root, ...visible.filter((c) => c.parentId === root.id).sort(byName)]);
}

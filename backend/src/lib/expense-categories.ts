import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-helpers";

// Catégorie de dépense avec sa catégorie principale, pour l'afficher en
// « Principale › Sous-catégorie ».
export const CATEGORY_WITH_PARENT = { include: { parent: { select: { id: true, name: true } } } } as const;

export function categoryLabel(category: { name: string; parent?: { name: string } | null }): string {
  return category.parent ? `${category.parent.name} › ${category.name}` : category.name;
}

// Libellés complets de toutes les catégories (rapports, budgets, export).
export async function categoryLabels(): Promise<Map<string, string>> {
  const categories = await prisma.expenseCategory.findMany({ select: { id: true, ...CATEGORY_WITH_PARENT.include, name: true } });
  return new Map(categories.map((c) => [c.id, categoryLabel(c)]));
}

// Catégorie principale choisie pour `selfId` (null = catégorie principale) :
// elle doit exister, être elle-même principale et ne pas être la catégorie
// modifiée ; une catégorie qui a des sous-catégories ne peut pas en devenir une.
export async function validateParent(parentId: unknown, selfId?: string): Promise<string | null> {
  if (parentId === null || parentId === undefined || parentId === "") return null;
  if (typeof parentId !== "string") throw new ApiError(400, "Catégorie principale invalide");
  if (parentId === selfId) throw new ApiError(400, "Une catégorie ne peut pas être sa propre sous-catégorie");
  const parent = await prisma.expenseCategory.findUnique({ where: { id: parentId }, select: { parentId: true } });
  if (!parent) throw new ApiError(400, "Catégorie principale introuvable");
  if (parent.parentId) throw new ApiError(400, "Une sous-catégorie ne peut pas avoir elle-même de sous-catégories");
  if (selfId && (await prisma.expenseCategory.count({ where: { parentId: selfId } })) > 0) {
    throw new ApiError(400, "Cette catégorie a des sous-catégories : elle doit rester une catégorie principale");
  }
  return parentId;
}

// Une nouvelle dépense ou un modèle récurrent ne peut utiliser qu'une
// catégorie active.
export async function assertActiveCategory(categoryId: unknown): Promise<string> {
  if (typeof categoryId !== "string" || !categoryId) throw new ApiError(400, "Catégorie requise");
  const category = await prisma.expenseCategory.findUnique({ where: { id: categoryId }, select: { isActive: true, name: true } });
  if (!category) throw new ApiError(400, "Catégorie introuvable");
  if (!category.isActive) throw new ApiError(400, `La catégorie « ${category.name} » est désactivée`);
  return categoryId;
}

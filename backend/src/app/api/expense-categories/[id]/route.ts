import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole, handleApiError, ApiError } from "@/lib/api-helpers";
import { parseBudget } from "@/lib/expense-budgets";
import { CATEGORY_WITH_PARENT, validateParent } from "@/lib/expense-categories";

// PATCH : nom, catégorie principale, budget mensuel, active ou désactivée
// (seuls les champs présents changent).
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const body = await request.json();
    const existing = await prisma.expenseCategory.findUnique({ where: { id: params.id } });
    if (!existing) throw new ApiError(404, "Catégorie introuvable");

    const data: { name?: string; monthlyBudget?: number | null; parentId?: string | null; isActive?: boolean } = {};
    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
      if (!name) throw new ApiError(400, "Le nom est requis");
      const other = await prisma.expenseCategory.findUnique({ where: { name } });
      if (other && other.id !== existing.id) throw new ApiError(409, `La catégorie « ${name} » existe déjà`);
      data.name = name;
    }
    const budget = parseBudget(body.monthlyBudget);
    if (budget !== undefined) data.monthlyBudget = budget;
    if (body.parentId !== undefined) data.parentId = await validateParent(body.parentId, existing.id);
    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);

    const category = await prisma.expenseCategory.update({ where: { id: params.id }, data, ...CATEGORY_WITH_PARENT });
    return NextResponse.json(category);
  } catch (error) {
    return handleApiError(error);
  }
}

// DELETE : seulement une catégorie jamais utilisée ; sinon, la désactiver
// garde l'historique des dépenses.
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    await requireRole(request, ["ADMIN", "MODERATOR"]);
    const [expenses, recurring, children] = await Promise.all([
      prisma.expense.count({ where: { categoryId: params.id } }),
      prisma.recurringExpense.count({ where: { categoryId: params.id } }),
      prisma.expenseCategory.count({ where: { parentId: params.id } }),
    ]);
    if (expenses > 0 || recurring > 0 || children > 0) {
      const uses = [
        expenses > 0 ? `${expenses} dépense${expenses > 1 ? "s" : ""}` : "",
        recurring > 0 ? `${recurring} dépense${recurring > 1 ? "s" : ""} récurrente${recurring > 1 ? "s" : ""}` : "",
        children > 0 ? `${children} sous-catégorie${children > 1 ? "s" : ""}` : "",
      ].filter(Boolean);
      throw new ApiError(409, `Catégorie utilisée (${uses.join(", ")}) : désactivez-la plutôt que de la supprimer.`);
    }
    const deleted = await prisma.expenseCategory.deleteMany({ where: { id: params.id } });
    if (deleted.count === 0) throw new ApiError(404, "Catégorie introuvable");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

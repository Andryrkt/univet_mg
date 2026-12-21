import { useAuth } from "../context/AuthContext";
import { SimpleCrudPage } from "../components/crud/SimpleCrudPage";
import type { ExpenseCategory } from "../lib/types";
import { formatAmount } from "../lib/format";

export function ExpenseCategoriesPage() {
  const { user } = useAuth();
  const canWrite = user?.role === "ADMIN" || user?.role === "MODERATOR";

  return (
    <SimpleCrudPage<ExpenseCategory>
      title="Catégories de dépenses"
      description="Classez vos dépenses (loyer, salaires, transport, fournitures…). Ajoutez, renommez ou supprimez librement selon vos besoins — elles sont ensuite proposées lors de l'enregistrement d'une dépense. Un budget mensuel facultatif permet de suivre la consommation de chaque catégorie (jauge dans le rapport, alerte en cas de dépassement)."
      endpoint="/expense-categories"
      canWrite={canWrite}
      fields={[
        { name: "name", label: "Nom", required: true },
        {
          name: "monthlyBudget",
          label: "Budget mensuel (Ar, optionnel)",
          type: "number",
          placeholder: "Aucun budget",
          help: "Montant à ne pas dépasser chaque mois pour cette catégorie, tous emplacements confondus. Le rapport des dépenses affiche une jauge ; le tableau de bord et le formulaire de dépense alertent à 80 % et en cas de dépassement. Laissez vide pour ne pas suivre de budget.",
        },
      ]}
      columns={[
        { key: "name", label: "Nom" },
        {
          key: "monthlyBudget",
          label: "Budget mensuel",
          render: (c) => (c.monthlyBudget ? `${formatAmount(c.monthlyBudget)} Ar` : "—"),
        },
      ]}
    />
  );
}

import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { Select } from "../ui/Select";
import { HelpTooltip } from "../ui/HelpTooltip";

type Payees = { suppliers: { id: string; name: string }[]; names: string[] };

// Choix du bénéficiaire : un fournisseur, ou un nom libre (déjà utilisé ou
// nouveau, via « Utiliser »). `reloadKey` relance le chargement de la liste
// (après une saisie qui a pu ajouter un nom).
export function PayeeSelect({
  value,
  onChange,
  reloadKey = 0,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  reloadKey?: number;
  label?: ReactNode;
}) {
  const [payees, setPayees] = useState<Payees>({ suppliers: [], names: [] });

  useEffect(() => {
    api
      .get<Payees>("/expenses/payees")
      .then((p) =>
        // Garde un nom libre choisi mais pas encore enregistré.
        setPayees((prev) => ({ suppliers: p.suppliers, names: Array.from(new Set([...p.names, ...prev.names])) }))
      )
      .catch(() => undefined);
  }, [reloadKey]);

  // Nom tapé : fournisseur ou nom libre existant (sans tenir compte de la
  // casse), sinon nouveau nom libre.
  function handleCreate(raw: string) {
    const name = raw.trim().replace(/\s+/g, " ");
    if (!name) return;
    const key = name.toLocaleLowerCase("fr");
    const supplier = payees.suppliers.find((s) => s.name.toLocaleLowerCase("fr") === key);
    if (supplier) {
      onChange(`s:${supplier.id}`);
      return;
    }
    const existing = payees.names.find((n) => n.toLocaleLowerCase("fr") === key);
    if (!existing) setPayees((p) => ({ ...p, names: [...p.names, name].sort((a, b) => a.localeCompare(b, "fr")) }));
    onChange(`t:${existing ?? name}`);
  }

  // Une valeur venue d'ailleurs (modèle récurrent) doit figurer dans la liste.
  const names = value.startsWith("t:") && !payees.names.includes(value.slice(2)) ? [...payees.names, value.slice(2)] : payees.names;

  return (
    <Select
      label={
        label ?? (
          <span className="inline-flex items-center gap-1.5">
            Bénéficiaire (optionnel)
            <HelpTooltip text="À qui l'argent a été versé : choisissez un fournisseur, ou tapez un nom (propriétaire des locaux, JIRAMA, prestataire…) puis « Utiliser ». Les noms déjà utilisés sont proposés pour garder la même orthographe." />
          </span>
        )
      }
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onCreate={handleCreate}
      createLabel={(q) => `Utiliser « ${q} » (nom libre)`}
      placeholder="Fournisseur ou nom…"
    >
      <option value="">Aucun</option>
      {payees.suppliers.map((s) => (
        <option key={`s:${s.id}`} value={`s:${s.id}`}>
          {s.name} — fournisseur
        </option>
      ))}
      {names.map((n) => (
        <option key={`t:${n}`} value={`t:${n}`}>
          {n}
        </option>
      ))}
    </Select>
  );
}

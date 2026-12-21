import type { Role } from "./types";
import {
  HomeIcon,
  BoxIcon,
  TagIcon,
  ScaleIcon,
  TruckIcon,
  ClipboardListIcon,
  ClipboardCheckIcon,
  RotateCcwIcon,
  MapPinIcon,
  TransferIcon,
  ChartBarIcon,
  CartIcon,
  ClockIcon,
  CoinsIcon,
  UsersIcon,
  UserCogIcon,
  SettingsIcon,
  BookOpenIcon,
  ReceiptIcon,
  ActivityIcon,
  StethoscopeIcon,
} from "../components/ui/icons";

export type IconComponent = (props: { className?: string }) => JSX.Element;
export type NavItem = { to: string; label: string; icon: IconComponent; roles?: Role[]; end?: boolean };
export type NavGroup = { label: string; items: NavItem[] };

export const navGroups: NavGroup[] = [
  {
    label: "Général",
    items: [
      { to: "/", label: "Tableau de bord", icon: HomeIcon, end: true },
      { to: "/guide", label: "Guide", icon: BookOpenIcon },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { to: "/produits", label: "Produits", icon: BoxIcon },
      { to: "/soins", label: "Soins", icon: StethoscopeIcon },
      { to: "/categories", label: "Catégories", icon: TagIcon, roles: ["ADMIN", "MODERATOR"] },
      { to: "/unites", label: "Unités", icon: ScaleIcon, roles: ["ADMIN", "MODERATOR"] },
    ],
  },
  {
    label: "Achats",
    items: [
      { to: "/fournisseurs", label: "Fournisseurs", icon: TruckIcon, roles: ["ADMIN", "MODERATOR"] },
      { to: "/commandes", label: "Commandes fournisseurs", icon: ClipboardListIcon, roles: ["ADMIN", "MODERATOR"] },
      { to: "/reapprovisionnement", label: "Réapprovisionnement", icon: RotateCcwIcon, roles: ["ADMIN", "MODERATOR"] },
    ],
  },
  {
    label: "Stock",
    items: [
      { to: "/emplacements", label: "Emplacements", icon: MapPinIcon, roles: ["ADMIN", "MODERATOR"] },
      { to: "/transferts-stock", label: "Transferts de stock", icon: TransferIcon, roles: ["ADMIN", "MODERATOR"] },
      { to: "/inventaires", label: "Inventaires", icon: ClipboardCheckIcon, roles: ["ADMIN", "MODERATOR"] },
      { to: "/mouvements-stock", label: "Mouvements de stock", icon: ChartBarIcon, roles: ["ADMIN", "MODERATOR"] },
    ],
  },
  {
    label: "Ventes",
    items: [
      { to: "/ventes", label: "Point de vente", icon: CartIcon },
      { to: "/historique-ventes", label: "Historique des ventes", icon: ClockIcon },
      { to: "/caisse", label: "Caisse", icon: CoinsIcon },
      { to: "/clients", label: "Clients", icon: UsersIcon },
      { to: "/promotions", label: "Promotions", icon: TagIcon, roles: ["ADMIN", "MODERATOR"] },
    ],
  },
  {
    label: "Dépenses",
    items: [
      { to: "/depenses", label: "Dépenses", icon: ReceiptIcon, end: true },
      { to: "/depenses/rapport", label: "Rapport des dépenses", icon: ChartBarIcon },
      { to: "/depenses/recurrentes", label: "Dépenses récurrentes", icon: RotateCcwIcon, roles: ["ADMIN", "MODERATOR"] },
      { to: "/categories-depenses", label: "Catégories de dépenses", icon: TagIcon, roles: ["ADMIN", "MODERATOR"] },
    ],
  },
  {
    label: "Administration",
    items: [
      { to: "/utilisateurs", label: "Utilisateurs", icon: UserCogIcon, roles: ["ADMIN"] },
      { to: "/connexions", label: "Connexions", icon: ActivityIcon, roles: ["ADMIN"] },
      { to: "/parametres", label: "Paramètres", icon: SettingsIcon, roles: ["ADMIN"] },
    ],
  },
];

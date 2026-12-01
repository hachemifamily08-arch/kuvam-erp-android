import {
  LayoutDashboard, Users, Truck, Package, Hammer, FileText, ClipboardList, ShoppingBag,
  Receipt, Wallet, ShoppingCart, UserCheck, Settings, ScanLine, type LucideIcon,
} from "lucide-react";
import type { ModuleKey } from "../auth/roles";

export interface NavItem {
  key: ModuleKey;
  path: string;
  label: string;
  icon: LucideIcon;
  /** Étape du plan où le module sera développé. */
  stage: number;
  description: string;
  group: "Général" | "Ventes" | "Production & stock" | "Gestion";
}

export const NAV_ITEMS: NavItem[] = [
  { key: "dashboard", path: "/", label: "Tableau de bord", icon: LayoutDashboard, stage: 5, group: "Général", description: "Chiffre d'affaires, impayés, stock bas, fabrication en cours" },
  { key: "clients", path: "/clients", label: "Clients", icon: Users, stage: 3, group: "Ventes", description: "Clients gros et détail, crédit, historique" },
  { key: "devis", path: "/devis", label: "Devis", icon: FileText, stage: 4, group: "Ventes", description: "Devis, envoi, conversion en commande" },
  { key: "commandes", path: "/commandes", label: "Commandes", icon: ClipboardList, stage: 4, group: "Ventes", description: "Commandes gros et en ligne, livraison" },
  { key: "ventes", path: "/ventes", label: "Ventes détail", icon: ShoppingBag, stage: 4, group: "Ventes", description: "Ventes au comptoir et en ligne" },
  { key: "factures", path: "/factures", label: "Factures", icon: Receipt, stage: 4, group: "Ventes", description: "Factures, avoirs, PDF" },
  { key: "paiements", path: "/paiements", label: "Paiements & COD", icon: Wallet, stage: 4, group: "Ventes", description: "Encaissements, paiement à la livraison, transporteurs" },
  { key: "articles", path: "/articles", label: "Articles & stock", icon: Package, stage: 3, group: "Production & stock", description: "Produits finis, matières, nomenclatures, mouvements" },
  { key: "fabrication", path: "/fabrication", label: "Fabrication", icon: Hammer, stage: 4, group: "Production & stock", description: "Tâches d'atelier, gammes, postes de travail" },
  { key: "atelier", path: "/atelier", label: "Poste atelier", icon: ScanLine, stage: 4, group: "Production & stock", description: "Badge QR, pointage et tâches sur téléphone" },
  { key: "fournisseurs", path: "/fournisseurs", label: "Fournisseurs", icon: Truck, stage: 3, group: "Gestion", description: "Fournisseurs et conditions d'achat" },
  { key: "achats", path: "/achats", label: "Achats & dépenses", icon: ShoppingCart, stage: 5, group: "Gestion", description: "Bon d'achat rapide, soldes fournisseurs, dépenses" },
  { key: "personnel", path: "/personnel", label: "Personnel & pointage", icon: UserCheck, stage: 3, group: "Gestion", description: "Employés et pointage" },
  { key: "parametres", path: "/parametres", label: "Paramètres", icon: Settings, stage: 2, group: "Gestion", description: "Utilisateurs, rôles, entreprise, postes" },
];

export const NAV_GROUPS = ["Général", "Ventes", "Production & stock", "Gestion"] as const;

// Rôles de l'ERP et droits d'accès par module.
// Ce fichier doit rester cohérent avec firestore.rules (les règles sont la vraie barrière ;
// ce fichier sert à adapter le menu et les écrans).

export const ROLES = ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "ATELIER", "LOGISTIQUE", "COMPTABILITE"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrateur",
  COMMERCIAL: "Commercial (gros)",
  VENTE_LIGNE: "Vente en ligne (détail)",
  ATELIER: "Atelier",
  LOGISTIQUE: "Logistique",
  COMPTABILITE: "Comptabilité",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  ADMIN: "Accès total, paramètres et utilisateurs",
  COMMERCIAL: "Clients pro, devis, commandes, factures",
  VENTE_LIGNE: "Ventes détail, livraisons, paiement à la livraison",
  ATELIER: "Fabrication, tâches, pointage — sans prix ni marges",
  LOGISTIQUE: "Stock, expéditions, fournisseurs, achats",
  COMPTABILITE: "Factures, paiements, achats, dépenses, paie",
};

/** Correspondance avec les rôles de l'ancien système (collection users). */
export const LEGACY_ROLE: Record<string, Role> = {
  responsable: "ADMIN",
  employe: "ATELIER",
};

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

export type ModuleKey =
  | "dashboard" | "clients" | "fournisseurs" | "articles" | "fabrication" | "atelier" | "devis" | "commandes"
  | "ventes" | "factures" | "paiements" | "achats" | "personnel" | "parametres";

const ALL = [...ROLES];

/** Qui voit quel module. */
export const MODULE_ACCESS: Record<ModuleKey, readonly Role[]> = {
  dashboard: ALL,
  clients: ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "LOGISTIQUE", "COMPTABILITE"],
  fournisseurs: ["ADMIN", "LOGISTIQUE", "COMPTABILITE"],
  articles: ALL,
  fabrication: ["ADMIN", "ATELIER", "LOGISTIQUE"],
  atelier: ["ADMIN", "ATELIER", "LOGISTIQUE"],
  devis: ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"],
  commandes: ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "LOGISTIQUE", "COMPTABILITE"],
  ventes: ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"],
  factures: ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"],
  paiements: ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "LOGISTIQUE", "COMPTABILITE"],
  achats: ["ADMIN", "LOGISTIQUE", "COMPTABILITE"],
  personnel: ["ADMIN", "ATELIER", "COMPTABILITE"],
  parametres: ["ADMIN"],
};

export function canAccess(role: Role | null | undefined, module: ModuleKey): boolean {
  return !!role && MODULE_ACCESS[module].includes(role);
}

/** Informations sensibles, rangées dans des collections séparées. */
export const canSeeCosts = (role: Role | null | undefined) => role === "ADMIN" || role === "COMPTABILITE";
export const canSeePay = (role: Role | null | undefined) => role === "ADMIN" || role === "COMPTABILITE";
/** Les prix de vente ne sont pas montrés à l'atelier. */
export const canSeeSalePrices = (role: Role | null | undefined) => !!role && role !== "ATELIER";

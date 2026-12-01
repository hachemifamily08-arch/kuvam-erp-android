// Les trois « applications » servies par le même site :
// - l'ERP complet (bureau), / ;
// - Kuvam Patron (téléphone du patron), /patron/ ;
// - Kuvam Atelier (téléphone des ouvriers), /ouvrier/.
// Chacune a son propre manifeste, donc sa propre icône une fois installée sur le téléphone.

export type AppKind = "erp" | "patron" | "ouvrier";

export function currentApp(pathname = typeof location !== "undefined" ? location.pathname : "/"): AppKind {
  if (pathname === "/patron" || pathname.startsWith("/patron/")) return "patron";
  if (pathname === "/ouvrier" || pathname.startsWith("/ouvrier/")) return "ouvrier";
  return "erp";
}

export const APP_INFO: Record<AppKind, { title: string; subtitle: string; icon: string }> = {
  erp: { title: "Kuvam ERP", subtitle: "Connectez-vous pour continuer", icon: "/icon.svg" },
  patron: { title: "Kuvam Patron", subtitle: "Le suivi de l'entreprise sur votre téléphone", icon: "/icon-patron.svg" },
  ouvrier: { title: "Kuvam Atelier", subtitle: "Connexion du téléphone de l'atelier (une seule fois)", icon: "/icon-atelier.svg" },
};

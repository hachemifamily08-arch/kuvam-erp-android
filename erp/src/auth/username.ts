// Firebase Authentication fonctionne avec des adresses e-mail.
// On garde les identifiants courts de l'ancien système (ghilas, kenza...)
// et on les transforme en adresse interne : ghilas@kuvam.erp

export const LOGIN_DOMAIN = "kuvam.erp";

/** Met un identifiant au format attendu : minuscules, sans accents ni espaces. */
export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, ".");
}

/** Vérifie un identifiant. Renvoie un message d'erreur, ou null s'il est correct. */
export function usernameError(raw: string): string | null {
  const u = normalizeUsername(raw);
  if (u.length < 3) return "L'identifiant doit faire au moins 3 caractères.";
  if (u.length > 30) return "L'identifiant doit faire au plus 30 caractères.";
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(u)) return "Lettres, chiffres, point, tiret et tiret bas uniquement.";
  return null;
}

export function usernameToEmail(raw: string): string {
  const u = normalizeUsername(raw);
  return u.includes("@") ? u : `${u}@${LOGIN_DOMAIN}`;
}

export function emailToUsername(email: string | null | undefined): string {
  if (!email) return "";
  return email.endsWith(`@${LOGIN_DOMAIN}`) ? email.slice(0, -(LOGIN_DOMAIN.length + 1)) : email;
}

export function passwordError(pw: string): string | null {
  if (pw.length < 8) return "Le mot de passe doit faire au moins 8 caractères.";
  return null;
}

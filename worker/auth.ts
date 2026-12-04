// Mots de passe (PBKDF2-SHA256) et jetons de session. Rien n'est stocké en clair.

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const ITERATIONS = 100_000; // maximum accepté par les Workers

export function randomHex(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return hex(a);
}

export async function hashPassword(password: string, salt = randomHex(16)) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: ITERATIONS }, key, 256);
  return { hash: hex(bits), salt };
}

export async function verifyPassword(password: string, hash: string, salt: string) {
  const h = (await hashPassword(password, salt)).hash;
  if (h.length !== hash.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

export async function sha256(s: string) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

export function passwordProblem(p: unknown): string | null {
  if (typeof p !== "string" || p.length < 8) return "Le mot de passe doit faire au moins 8 caractères.";
  if (p.length > 200) return "Mot de passe trop long.";
  return null;
}

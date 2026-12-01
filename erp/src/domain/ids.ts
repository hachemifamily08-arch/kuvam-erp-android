// Identifiants et numéros de documents, compatibles avec l'ancien système.
//
// Identifiant : numéro du poste × 1 000 000 000 + compteur du poste
//   ex. poste 3, 7e document -> "3000000007"
// Numéro de document : préfixe + année sur 2 chiffres + "-" + lettre du poste + numéro sur 4 chiffres
//   ex. facture, 2026, poste B, 1re -> "FA26-B0001"
//
// Chaque poste a ses propres compteurs : deux postes ne peuvent jamais produire
// le même identifiant ni le même numéro, même hors ligne.

export const DEVICE_BLOCK = 1_000_000_000;

/** Préfixes des documents. FA et CM viennent de l'ancien système. */
export const DOC_PREFIX = {
  facture: "FA",
  commande: "CM",
  devis: "DV",
  avoir: "AV",
  bonLivraison: "BL",
  bonCommandeFournisseur: "BC",
  bonFabrication: "OF",
  vente: "VT",
  paiement: "PA",
  achat: "BA",
  depense: "DP",
} as const;
export type DocKind = keyof typeof DOC_PREFIX;

/** 1 -> A, 2 -> B, ... 26 -> Z, 27 -> AA (comme les colonnes d'Excel). */
export function deviceLetter(deviceNo: number): string {
  if (!Number.isInteger(deviceNo) || deviceNo < 1) throw new Error(`Numéro de poste invalide : ${deviceNo}`);
  let n = deviceNo;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function makeId(deviceNo: number, counter: number): string {
  if (!Number.isInteger(counter) || counter < 1 || counter >= DEVICE_BLOCK) throw new Error(`Compteur invalide : ${counter}`);
  return String(deviceNo * DEVICE_BLOCK + counter);
}

/** Retrouve le poste et le compteur à partir d'un identifiant numérique. */
export function parseId(id: string | number): { deviceNo: number; counter: number } | null {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n < DEVICE_BLOCK) return null;
  return { deviceNo: Math.floor(n / DEVICE_BLOCK), counter: n % DEVICE_BLOCK };
}

/** Clé de compteur pour un type de document et une année : "FA26". */
export function seqKey(kind: DocKind, year: number): string {
  return `${DOC_PREFIX[kind]}${String(year % 100).padStart(2, "0")}`;
}

export function makeDocNumber(kind: DocKind, year: number, letter: string, seq: number): string {
  if (!Number.isInteger(seq) || seq < 1) throw new Error(`Numéro invalide : ${seq}`);
  return `${seqKey(kind, year)}-${letter}${String(seq).padStart(4, "0")}`;
}

const DOC_NUMBER_RE = /^([A-Z]{2})(\d{2})-([A-Z]+)(\d{4,})$/;

export function parseDocNumber(num: string): { prefix: string; year2: number; letter: string; seq: number } | null {
  const m = DOC_NUMBER_RE.exec(num);
  if (!m) return null;
  return { prefix: m[1], year2: Number(m[2]), letter: m[3], seq: Number(m[4]) };
}

/** Plus grand identifiant déjà utilisé par un poste, parmi une liste d'identifiants. */
export function maxCounterFor(deviceNo: number, ids: Iterable<string>): number {
  let max = 0;
  for (const id of ids) {
    const p = parseId(id);
    if (p && p.deviceNo === deviceNo && p.counter > max) max = p.counter;
  }
  return max;
}

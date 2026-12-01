// Lecture d'un bon d'achat / bon de livraison fournisseur à partir du texte reconnu sur la photo.
// Fonctions pures (testées) : l'OCR lui-même est dans src/domain/ocr.ts.
// Rien n'est enregistré sans vérification : l'écran de contrôle laisse le patron corriger chaque ligne.

import { norm } from "./business";

export interface ReceiptLine {
  description: string;
  qty: number;
  unit_price: number;
  total?: number;
  unit: string;
  /** "ok" : quantité × prix = total ; "bas" : à vérifier. */
  confidence: "ok" | "bas";
}

export interface ParsedReceipt {
  supplier: string;
  date: string | null; // AAAA-MM-JJ
  reference: string;
  lines: ReceiptLine[];
  /** Total TTC lu en bas du ticket, s'il a été trouvé. */
  total: number | null;
  /** true : la somme quantité × prix des lignes retombe sur le total du ticket (lecture très fiable). */
  consistent: boolean;
}

const SKIP_ANY = /recus|rendu|a payer|total|ttc|tva|timbre|netapayer|net a payer|montant|remise|acompte|versement/;
const SKIP = /\b(total|t\.?v\.?a|ttc|h\.?t\b|timbre|net a payer|montant|remise|rabais|solde|acompte|versement|reste|date|tel|t[ée]l[ée]phone|fax|adresse|n\.?i\.?f|n\.?i\.?s|r\.?c\b|a\.?i\b|rib|ccp|signature|cachet|merci|designation|d[ée]signation|quantit[ée]|qte|prix|unitaire|client|fournisseur|facture|bon de|bon n|page|arr[êe]t[ée]|mode de|paiement|especes|cheque)\b/i;

const UNITS: [RegExp, string][] = [
  [/\b(m2|m²|m\s?carr[ée]s?)\b/i, "m²"],
  [/\b(ml|m\.l|m[èe]tres? lin[ée]aires?)\b/i, "ml"],
  [/\b(kg|kilos?)\b/i, "kg"],
  [/\b(litres?|lt)\b/i, "L"],
  [/\b(plaques?|panneaux?|feuilles?|pl)\b/i, "plaque"],
  [/\b(rouleaux?|rlx|rl)\b/i, "rouleau"],
  [/\b(sacs?)\b/i, "sac"],
  [/\b(bo[iî]tes?|bt)\b/i, "boîte"],
  [/\b(pcs?|pi[èe]ces?|unit[ée]s?)\b/i, "pièce"],
];

export function guessUnit(text: string): string {
  for (const [re, u] of UNITS) if (re.test(text)) return u;
  return "pièce";
}

/** Corrige les confusions classiques de l'OCR dans un mot qui doit être un nombre (O→0, l→1…). */
function fixDigits(tok: string): string {
  if (/^[\dOoIl|.,]+$/.test(tok) && /\d/.test(tok)) return tok.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1");
  return tok;
}

const isNumTok = (t: string) => /^\d+(?:[.,]\d{1,3})?$/.test(fixDigits(t));

export function toNumber(tok: string): number {
  const t = fixDigits(tok).replace(",", ".");
  return Number(t);
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.011, Math.abs(b) * 0.012);

interface Cand { vals: number[]; merges: number }

/** Toutes les façons de regrouper les nombres de fin de ligne (« 4 200,00 » = 4200 ou 4 puis 200). */
function groupings(toks: string[]): Cand[] {
  const out: Cand[] = [];
  const rec = (i: number, vals: number[], merges: number) => {
    if (i >= toks.length) { out.push({ vals, merges }); return; }
    rec(i + 1, [...vals, toNumber(toks[i])], merges);
    const a = fixDigits(toks[i]);
    const b = i + 1 < toks.length ? fixDigits(toks[i + 1]) : "";
    if (/^\d{1,3}$/.test(a) && /^\d{3}(?:[.,]\d{1,2})?$/.test(b)) rec(i + 2, [...vals, toNumber(a + b)], merges + 1);
  };
  rec(0, [], 0);
  return out;
}

/** Choisit (quantité, prix unitaire, total) dans les nombres de fin de ligne. */
function pickNumbers(tail: string[]): { qty: number; unit_price: number; total?: number; ok: boolean } | null {
  if (tail.length === 0) return null;
  let best: { score: number; qty: number; unit_price: number; total?: number; ok: boolean } | null = null;
  for (const c of groupings(tail)) {
    const v = c.vals;
    let r: { score: number; qty: number; unit_price: number; total?: number; ok: boolean } | null = null;
    if (v.length >= 3) {
      const [q, p, t] = v.slice(-3);
      if (q > 0 && p > 0 && close(q * p, t)) r = { score: 10, qty: q, unit_price: p, total: t, ok: true };
      else r = { score: 1, qty: v[0], unit_price: t, ok: false };
    } else if (v.length === 2) {
      const [a, b] = v;
      r = { score: 2, qty: a, unit_price: b, ok: false };
    } else {
      r = { score: 1, qty: 1, unit_price: v[0], ok: false };
    }
    // 4 nombres ou plus (ex. « 3 1 4 300,00 ») : « 4 300,00 » est un prix ; sinon (« 10 450,00 ») on ne fusionne pas
    r.score += (r.ok || tail.length < 4 ? -0.5 : 0.5) * c.merges;
    if (!best || r.score > best.score) best = r;
  }
  return best && best.unit_price > 0 && best.qty > 0 ? best : null;
}

/** Date au format AAAA-MM-JJ trouvée dans une ligne (JJ/MM/AAAA, JJ-MM-AA…). */
export function findDate(text: string): string | null {
  const m = /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})\b/.exec(text);
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]);
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 2000 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseReceipt(text: string): ParsedReceipt {
  const rows = text.split(/\r?\n/).map((l) => l.replace(/[|_~=]+/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const res: ParsedReceipt = { supplier: "", date: null, reference: "", lines: [], total: null, consistent: false };

  for (const row of rows) {
    if (!res.date) res.date = findDate(row);
    if (!res.reference) {
      const m = /(?:n[°o˚]|num[ée]ro|ref)\s*[:.]?\s*([A-Z0-9][A-Z0-9\/\-]{2,})/i.exec(row);
      if (m && /bon|facture|bl\b|n[°o˚]/i.test(row)) res.reference = m[1];
    }
  }
  // Fournisseur : première ligne qui ressemble à un nom (au moins 4 lettres, pas un mot-clé)
  for (const row of rows.slice(0, 6)) {
    const letters = (row.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
    if (letters >= 4 && !SKIP.test(row) && !/\d{4,}/.test(row) && looksLikeText(row)) { res.supplier = row.replace(/[^A-Za-zÀ-ÿ0-9&' .\-]/g, "").trim(); break; }
  }

  const letters = (t: string) => (t.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
  let pending: string | null = null;
  for (const row of rows) {
    if (/total|a payer|à payer|net a payer/i.test(norm(row)) && /ttc|payer|general/i.test(norm(row))) {
      const m = /(\d{1,3}(?: \d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:da|dzd)?\s*$/i.exec(row);
      if (m && res.total === null) res.total = toNumber(m[1].replace(/ /g, ""));
      continue;
    }
    if (SKIP.test(row) || SKIP_ANY.test(norm(row))) continue;
    const toks = row.split(" ");
    const tail: string[] = [];
    let i = toks.length;
    while (i > 0 && tail.length < 6 && (isNumTok(toks[i - 1]) || /^(?:da|dzd|dinars?|x)$/i.test(toks[i - 1]))) {
      if (!/^(?:da|dzd|dinars?|x)$/i.test(toks[i - 1])) tail.unshift(toks[i - 1]);
      i--;
    }
    let desc = toks.slice(0, i).join(" ");
    const nums = tail.length ? pickNumbers(tail) : null;
    if (!nums || letters(desc) < 3) {
      // ligne de texte sans prix : suite de la désignation précédente, ou début de la suivante
      const t = row.replace(/[\s.:;,\-_]+$/, "");
      if (letters(t) >= 6 && !nums) pending = t;
      else if (letters(t) >= 1 && letters(t) < 8 && !nums && res.lines.length) {
        const last = res.lines[res.lines.length - 1];
        last.description = (last.description + " " + t).trim();
      }
      continue;
    }
    desc = desc.replace(/^\s*\d{1,3}\s*[.\-)]\s*/, "").replace(/^\d{1,2}\s+(?=[A-Za-zÀ-ÿ])/, "").replace(/[\s.:;,\-_]+$/, "").trim();
    if (!desc) continue;
    if (pending && letters(desc) < 8) desc = (pending + " " + desc).trim();
    if (!looksLikeText(desc)) { pending = null; continue; }
    pending = null;
    res.lines.push({
      description: desc,
      qty: nums.qty,
      unit_price: Math.round(nums.unit_price * 100) / 100,
      total: nums.total,
      unit: guessUnit(row),
      confidence: nums.ok ? "ok" : "bas",
    });
  }
  if (res.total !== null && res.lines.length) {
    const sum = res.lines.reduce((t, l) => t + l.qty * l.unit_price, 0);
    if (close(sum, res.total)) {
      res.consistent = true;
      for (const l of res.lines) l.confidence = "ok";
    }
  }
  return res;
}

// ---------------------------------------------------------------- rapprochement avec la bibliothèque

const STOP = new Set(["de", "du", "des", "la", "le", "les", "en", "et", "pour", "avec", "x", "mm", "cm", "m"]);

function tokens(s: string): string[] {
  return norm(s).replace(/(\d)([a-z])/g, "$1 $2").replace(/(\d)x(?=\d)/g, "$1 ").replace(/[^a-z0-9.,]+/g, " ").split(" ").map((t) => t.replace(/[.,]+$/, "")).filter((t) => t && !STOP.has(t));
}

/** Ressemblance entre deux désignations (0 à 1) : mots communs, les nombres (épaisseur, dimensions) comptent double. */
export function similarity(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const w = (t: string) => (/\d/.test(t) ? 2 : 1);
  const sb = new Set(tb);
  let common = 0, totalA = 0;
  for (const t of ta) { totalA += w(t); if (sb.has(t)) common += w(t); }
  const sa = new Set(ta);
  let totalB = 0;
  for (const t of tb) totalB += w(t);
  const commonB = tb.reduce((s, t) => s + (sa.has(t) ? w(t) : 0), 0);
  return (common / totalA + commonB / totalB) / 2;
}

export function bestMatch<T extends { id: string; name: string }>(description: string, library: T[]): { item: T; score: number } | null {
  let best: { item: T; score: number } | null = null;
  for (const item of library) {
    const s = similarity(description, item.name);
    if (!best || s > best.score) best = { item, score: s };
  }
  return best && best.score >= 0.5 ? best : null;
}

/** Écarte le bruit de l'OCR (taches, tampon, pliures) : une désignation doit contenir un vrai mot et peu de symboles bizarres. */
export function looksLikeText(t: string): boolean {
  if (!/[A-Za-zÀ-ÿ]{3,}/.test(t)) return false;
  const odd = (t.match(/[^A-Za-zÀ-ÿ0-9 *x×.,'"°\-\/+()]/g) ?? []).length;
  return odd / t.length < 0.07;
}

/** Note d'une lecture (pour choisir la meilleure passe) : lignes avec prix, lignes fiables, total retrouvé. */
export function scoreReceipt(r: ParsedReceipt): number {
  return r.lines.length * 2 + r.lines.filter((l) => l.confidence === "ok").length + (r.consistent ? 20 : 0) + (r.supplier ? 1 : 0);
}

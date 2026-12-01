// Calculs des documents de vente (devis, commandes, factures, avoirs, ventes détail).
// Module unique, sans Firebase, testé automatiquement : tous les écrans l'utilisent.

export interface SaleLine {
  product_id?: number | null;
  description?: string;
  qty: number;
  unit_price: number;
  /** Remise de la ligne en % (facultative). */
  discount_pct?: number;
}

export interface Totals {
  /** Somme des lignes, après remises de ligne. */
  gross: number;
  /** Remise globale en DA. */
  discount: number;
  total_ht: number;
  tva: number;
  timbre: number;
  total_ttc: number;
}

/** Arrondi au centime (évite les 0,1 + 0,2). */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function lineTotal(l: SaleLine): number {
  const pct = Math.min(Math.max(num(l.discount_pct), 0), 100);
  return round2(num(l.qty) * num(l.unit_price) * (1 - pct / 100));
}

/** HT, remise globale (%), TVA (%), droit de timbre (DA, saisi), TTC. */
export function computeTotals(lines: SaleLine[], opts: { discount_pct?: number; tva_pct?: number; timbre?: number } = {}): Totals {
  const gross = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  const dPct = Math.min(Math.max(num(opts.discount_pct), 0), 100);
  const discount = round2(gross * dPct / 100);
  const total_ht = round2(gross - discount);
  const tva = round2(total_ht * Math.max(num(opts.tva_pct), 0) / 100);
  const timbre = round2(Math.max(num(opts.timbre), 0));
  return { gross, discount, total_ht, tva, timbre, total_ttc: round2(total_ht + tva + timbre) };
}

// ---------------- Statuts ----------------

export const QUOTE_STATUSES = ["Brouillon", "Envoyé", "Accepté", "Refusé", "Converti"] as const;
export const ORDER_STATUSES = ["Nouvelle", "Confirmée", "En fabrication", "Prête", "Livrée", "Annulée"] as const;
export const INVOICE_STATUSES = ["Brouillon", "Émise", "Payée partiellement", "Payée", "En retard", "Annulée"] as const;
export const PAYMENT_METHODS = ["Espèces", "Chèque", "Virement", "Versement CCP", "COD (livraison)", "Autre"] as const;
export const ORDER_PAYMENT_TERMS = ["Crédit", "Espèces", "Chèque", "Virement", "COD"] as const;

/** Statut d'une facture validée après un paiement. */
export function statusAfterPayment(totalTtc: number, paid: number): "Émise" | "Payée partiellement" | "Payée" {
  const due = round2(num(totalTtc) - num(paid));
  if (num(paid) <= 0) return "Émise";
  if (due <= 0.005) return "Payée";
  return "Payée partiellement";
}

export function remaining(inv: { total_ttc?: number; paid?: number }): number {
  return round2(Math.max(num(inv.total_ttc) - num(inv.paid), 0));
}

/** Statut affiché : une facture émise non soldée dont l'échéance est passée est « En retard ». */
export function displayInvoiceStatus(inv: { status?: string; due_date?: string; total_ttc?: number; paid?: number }, today: string): string {
  const s = inv.status ?? "Émise";
  if ((s === "Émise" || s === "Payée partiellement") && inv.due_date && inv.due_date < today && remaining(inv) > 0) return "En retard";
  return s;
}

export function statusTone(status: string | undefined): "neutral" | "success" | "warning" | "danger" {
  switch (status) {
    case "Payée": case "Livrée": case "Accepté": case "Converti": case "Fait": return "success";
    case "Annulée": case "Refusé": case "En retard": case "Retournée": return "danger";
    case "Brouillon": case "Nouvelle": case "À faire": return "neutral";
    default: return "warning";
  }
}

/** Date + n jours, au format AAAA-MM-JJ. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + Math.round(num(days))));
  return t.toISOString().slice(0, 10);
}

// ---------------- Montant en lettres (factures algériennes) ----------------

const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix",
  "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

function below100(n: number): string {
  if (n < 20) return UNITS[n];
  if (n < 70) {
    const t = Math.floor(n / 10), u = n % 10;
    if (u === 0) return TENS[t];
    if (u === 1) return `${TENS[t]} et un`;
    return `${TENS[t]}-${UNITS[u]}`;
  }
  if (n < 80) return n === 71 ? "soixante et onze" : `soixante-${UNITS[n - 60]}`;
  if (n === 80) return "quatre-vingts";
  return `quatre-vingt-${UNITS[n - 80]}`;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  if (h === 0) return below100(r);
  const head = h === 1 ? "cent" : `${UNITS[h]} cent${r === 0 ? "s" : ""}`;
  return r === 0 ? head : `${head} ${below100(r)}`;
}

/** 169200 -> "cent soixante-neuf mille deux cents". Entiers de 0 à 999 999 999 999. */
export function integerToFrench(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "zéro";
  const parts: string[] = [];
  const scales: [number, string, string][] = [[1e9, "milliard", "milliards"], [1e6, "million", "millions"]];
  for (const [size, one, many] of scales) {
    const q = Math.floor(n / size);
    if (q) {
      parts.push(`${below1000(q)} ${q > 1 ? many : one}`);
      n %= size;
    }
  }
  const th = Math.floor(n / 1000);
  if (th) {
    // « mille » est invariable, et « cents » perd son s devant mille
    parts.push(th === 1 ? "mille" : `${below1000(th).replace(/cents$/, "cent")} mille`);
    n %= 1000;
  }
  if (n) parts.push(below1000(n));
  return parts.join(" ");
}

/** "Cent soixante-neuf mille deux cents dinars algériens et cinquante centimes" */
export function amountInWords(amount: number): string {
  const a = round2(Math.abs(num(amount)));
  const da = Math.floor(a);
  const cts = Math.round((a - da) * 100);
  let s = `${integerToFrench(da)} dinar${da > 1 ? "s" : ""} algérien${da > 1 ? "s" : ""}`;
  if (cts) s += ` et ${integerToFrench(cts)} centime${cts > 1 ? "s" : ""}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

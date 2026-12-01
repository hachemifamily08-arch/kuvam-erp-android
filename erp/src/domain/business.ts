// Règles de calcul de l'étape 3 (sans Firebase, testées automatiquement).

/** Sens d'un mouvement de stock selon son libellé. */
export const MOVE_KINDS = {
  "Entrée": 1,
  "Sortie": -1,
  "Ajustement": 0, // le signe est donné par la quantité saisie
  "Stock initial": 0,
  "Inventaire": 0,
} as const;
export type MoveKind = keyof typeof MOVE_KINDS;

/** Quantité signée à enregistrer. Pour Entrée/Sortie on saisit une quantité positive. */
export function signedQty(kind: MoveKind, qty: number): number {
  const s = MOVE_KINDS[kind];
  if (s === 0) return qty;
  return s * Math.abs(qty);
}

/** Pour un inventaire : écart entre le stock compté et le stock actuel. */
export function inventoryGap(current: number, counted: number): number {
  return Math.round((counted - current) * 1000) / 1000;
}

export type StockLevel = "rupture" | "bas" | "ok";

export function stockLevel(stock: number | undefined, min: number | undefined): StockLevel {
  const s = Number(stock ?? 0);
  const m = Number(min ?? 0);
  if (s <= 0) return "rupture";
  if (m > 0 && s <= m) return "bas";
  return "ok";
}

/** Durée en minutes entre deux heures "HH:MM(:SS)" du même jour. Null si incomplet ou incohérent. */
export function minutesBetween(checkIn: string | null | undefined, checkOut: string | null | undefined): number | null {
  const parse = (t: string) => {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t.trim());
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]) + Number(m[3] ?? 0) / 60;
  };
  if (!checkIn || !checkOut) return null;
  const a = parse(checkIn), b = parse(checkOut);
  if (a === null || b === null || b < a) return null;
  return Math.round(b - a);
}

export function formatDuration(minutes: number | null): string {
  if (minutes === null) return "—";
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

/** Total des minutes travaillées par employé sur une liste de pointages. */
export function minutesByWorker(rows: { worker_id: number; check_in: string; check_out?: string | null }[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of rows) {
    const d = minutesBetween(r.check_in, r.check_out);
    if (d !== null) out.set(r.worker_id, (out.get(r.worker_id) ?? 0) + d);
  }
  return out;
}

/** Statuts de facture qui ne comptent pas dans le reste à payer. */
const NOT_DUE = new Set(["Brouillon", "Annulée", "Annulee"]);

/** Reste à payer d'un client = factures émises - montants payés. */
export function clientBalance(invoices: { status?: string; total_ttc?: number; paid?: number }[]): number {
  let due = 0;
  for (const f of invoices) {
    if (NOT_DUE.has(f.status ?? "")) continue;
    due += Number(f.total_ttc ?? 0) - Number(f.paid ?? 0);
  }
  return Math.round(due * 100) / 100;
}

/** Recherche simple sans accents ni majuscules. */
export function norm(s: unknown): string {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export function matches(query: string, ...fields: unknown[]): boolean {
  const q = norm(query);
  if (!q) return true;
  return fields.some((f) => norm(f).includes(q));
}

/** Convertit une saisie en nombre (accepte la virgule). Vide -> undefined. */
export function parseNumber(v: string): number | undefined {
  const s = v.replace(/\s/g, "").replace(",", ".");
  if (s === "") return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

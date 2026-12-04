// Règles métier pures (testées sans base) : validation, totaux, numéros de commande.

export const ROLES = ["ADMIN", "COMMERCIAL", "COMPTABILITE", "ATELIER"] as const;
export type Role = (typeof ROLES)[number];
export const CLIENT_KINDS = ["Particulier", "Revendeur", "Entreprise"] as const;
export const ORDER_STATUSES = ["Nouvelle", "Confirmée", "En attente", "En attente matière", "Planifiée", "En fabrication", "Prête", "Livrée", "Annulée"] as const;
export const CHANNELS = ["Direct", "Facebook/Instagram", "Site web", "Revendeur"] as const;
export const PAYMENTS = ["À la livraison", "Espèces", "Virement", "Chèque"] as const;

/** Qui peut faire quoi. */
export const can = {
  readClients: (r: Role) => r !== "ATELIER",
  writeClients: (r: Role) => r === "ADMIN" || r === "COMMERCIAL",
  readOrders: (_r: Role) => true,
  writeOrders: (r: Role) => r === "ADMIN" || r === "COMMERCIAL",
  setOrderStatus: (r: Role) => r === "ADMIN" || r === "COMMERCIAL" || r === "ATELIER",
  seeMoney: (r: Role) => r !== "ATELIER",
  manageUsers: (r: Role) => r === "ADMIN",
  readShop: (_r: Role) => true,
};

export class Invalid extends Error {}
export class Forbidden extends Error {}
export const guard = (_c: unknown, ok: boolean) => { if (!ok) throw new Forbidden(); };

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const opt = (v: unknown, max = 500) => str(v, max) || null;
const oneOf = <T extends readonly string[]>(v: unknown, list: T, def: T[number]): T[number] => (list.includes(v as string) ? (v as T[number]) : def);
const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function cleanPhone(v: unknown) {
  const d = str(v, 40).replace(/[^\d+]/g, "");
  return d || null;
}

export interface ClientInput { name: string; kind: string; phone: string | null; email: string | null; city: string | null; address: string | null; notes: string | null }
export function validateClient(b: Record<string, unknown>): ClientInput {
  const name = str(b.name, 120);
  if (name.length < 2) throw new Invalid("Le nom du client est obligatoire.");
  const email = opt(b.email, 120);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Invalid("Adresse e-mail invalide.");
  return { name, kind: oneOf(b.kind, CLIENT_KINDS, "Particulier"), phone: cleanPhone(b.phone), email, city: opt(b.city, 80), address: opt(b.address, 300), notes: opt(b.notes, 2000) };
}

export interface LineInput { label: string; qty: number; unit_price: number; variante_id: number | null; product_id: number | null }
export interface OrderInput {
  client_id: number; date: string; delivery_date: string | null; status: string; channel: string; payment: string;
  deposit: number; notes: string | null; lines: LineInput[];
}

export function validateOrder(b: Record<string, unknown>, today: string): OrderInput {
  const client_id = Number(b.client_id);
  if (!Number.isInteger(client_id) || client_id <= 0) throw new Invalid("Choisissez un client.");
  const rawLines = Array.isArray(b.lines) ? b.lines : [];
  const lines: LineInput[] = rawLines.map((l: Record<string, unknown>) => ({
    label: str(l.label, 200),
    qty: Number(l.qty),
    unit_price: Math.round(Number(l.unit_price)),
    variante_id: Number.isInteger(Number(l.variante_id)) && Number(l.variante_id) > 0 ? Number(l.variante_id) : null,
    product_id: Number.isInteger(Number(l.product_id)) && Number(l.product_id) > 0 ? Number(l.product_id) : null,
  })).filter((l) => l.label);
  if (!lines.length) throw new Invalid("Ajoutez au moins une ligne à la commande.");
  for (const l of lines) {
    if (!(l.qty > 0) || l.qty > 100000) throw new Invalid(`Quantité invalide pour « ${l.label} ».`);
    if (!Number.isFinite(l.unit_price) || l.unit_price < 0) throw new Invalid(`Prix invalide pour « ${l.label} ».`);
  }
  const date = isDate(b.date) ? (b.date as string) : today;
  const delivery_date = isDate(b.delivery_date) ? (b.delivery_date as string) : null;
  if (delivery_date && delivery_date < date) throw new Invalid("La date de livraison est avant la date de commande.");
  const deposit = Math.max(0, Math.round(Number(b.deposit) || 0));
  const total = orderTotal(lines);
  if (deposit > total) throw new Invalid("L'acompte dépasse le total de la commande.");
  return {
    client_id, date, delivery_date, lines, deposit,
    status: oneOf(b.status, ["Nouvelle", "Confirmée"] as const, "Nouvelle"), // le reste est décidé par le planificateur
    channel: oneOf(b.channel, CHANNELS, "Direct"),
    payment: oneOf(b.payment, PAYMENTS, "À la livraison"),
    notes: opt(b.notes, 2000),
  };
}

export const orderTotal = (lines: { qty: number; unit_price: number }[]) => Math.round(lines.reduce((s, l) => s + l.qty * l.unit_price, 0));

/** C-2026-0001 */
export const orderNumber = (year: string, n: number) => `C-${year}-${String(n).padStart(4, "0")}`;

/** Date du jour en Algérie (UTC+1, pas d'heure d'été). */
export const todayDz = (now = new Date()) => new Date(now.getTime() + 3600_000).toISOString().slice(0, 10);

/** Statuts de la boutique en ligne, en français lisible. */
export const SHOP_STATUS: Record<string, string> = {
  nouvelle: "Nouvelle", confirmee: "Confirmée", injoignable: "Injoignable", annulee: "Annulée",
  expediee: "Expédiée", livree: "Livrée", retournee: "Retournée", echouee: "Échouée",
};

/** Maintenant en Algérie, « AAAA-MM-JJTHH:MM ». */
export const nowDz = (now = new Date()) => new Date(now.getTime() + 3600_000).toISOString().slice(0, 16);

export const writeProduction = (r: Role) => r === "ADMIN";
export const runTasks = (r: Role) => r === "ADMIN" || r === "ATELIER";

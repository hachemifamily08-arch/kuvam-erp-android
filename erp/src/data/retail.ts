// Ventes au détail (comptoir et en ligne), expéditions et paiement à la livraison (COD).

import { doc, writeBatch } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { nextDocNumber, nextId } from "./device";
import { addStockMove, clean, commitBatch } from "./store";
import { logAction } from "./audit";
import { localDate, localDateTime } from "../domain/dates";
import { computeTotals, round2, type SaleLine } from "../domain/sales";
import type { DocLine, Sale, Shipment } from "./types";

export const SHIPMENT_STATUSES = ["À expédier", "Expédiée", "Livrée", "Retournée", "Annulée"] as const;
export const RETAIL_PAYMENTS = ["Espèces", "COD", "Virement", "Versement CCP", "Carte"] as const;

/** Statut affiché d'une vente détail. */
export function saleStatus(s: Sale, sh?: Shipment | null): string {
  if (s.cancelled) return "Annulée";
  if (sh) return sh.remitted_at ? "Encaissée" : sh.status ?? "À expédier";
  if (s.status) return s.status;
  return Number(s.paid ?? 0) >= Number(s.total ?? 0) ? "Payée" : "À encaisser";
}

export interface RetailInput {
  date: string;
  channel: string;
  customer_name: string;
  customer_phone: string;
  wilaya: string;
  commune: string;
  address: string;
  payment: string;
  delivery_fee: number;
  carrier_id: number | null;
  notes: string;
  client_id: number | null;
}

/** Enregistre une vente : lignes, sortie de stock, et expédition COD si besoin. */
export async function createRetailSale(input: RetailInput, lines: SaleLine[], uid: string): Promise<{ id: string; number: string }> {
  const ls = lines.filter((l) => (l.product_id || (l.description ?? "").trim()) && Number(l.qty) > 0);
  if (ls.length === 0) throw new Error("Ajoutez au moins un article.");
  const t = computeTotals(ls);
  const id = nextId();
  const number = nextDocNumber("vente");
  const cod = input.payment === "COD";
  const total = t.total_ttc;
  const batch = writeBatch(db);
  let shipmentId: string | null = null;
  if (cod) {
    shipmentId = nextId();
    batch.set(doc(db, "shipments", shipmentId), clean({
      sale_id: Number(id), order_id: null, carrier_id: input.carrier_id, tracking: "", status: "À expédier",
      cod_amount: round2(total + input.delivery_fee), delivery_fee: input.delivery_fee, collected: 0,
      wilaya: input.wilaya, customer_name: input.customer_name, customer_phone: input.customer_phone,
      created_at: localDateTime(), company_id: COMPANY_ID,
    }));
  }
  batch.set(doc(db, "sales", id), clean({
    ...input, number, total, paid: cod ? 0 : total, status: cod ? "COD" : "Payée", cancelled: false,
    shipment_id: shipmentId ? Number(shipmentId) : null, user_id: uid, company_id: COMPANY_ID,
  }));
  ls.forEach((l, i) => {
    batch.set(doc(db, "sale_items", nextId()), clean({
      sale_id: Number(id), product_id: l.product_id ?? null, description: l.description ?? "", qty: Number(l.qty),
      unit_price: Number(l.unit_price), ...(l.discount_pct ? { discount_pct: Number(l.discount_pct) } : {}), position: i, company_id: COMPANY_ID,
    }));
    if (l.product_id) addStockMove(batch, { kind: "products", articleId: String(l.product_id), qty: -Number(l.qty), label: "Vente", ref: number, uid });
  });
  if (!cod && total > 0) {
    batch.set(doc(db, "payments", nextId()), clean({
      number: nextDocNumber("paiement"), sale_id: Number(id), invoice_id: null, client_id: input.client_id, amount: total,
      method: input.payment, date: input.date, reference: number, user_id: uid, company_id: COMPANY_ID,
    }));
  }
  await commitBatch(batch);
  return { id, number };
}

/** Annulation d'une vente non expédiée : remise en stock, expédition annulée. */
export async function cancelRetailSale(sale: Sale, lines: DocLine[], shipment: Shipment | null, reason: string, uid: string) {
  const batch = writeBatch(db);
  batch.update(doc(db, "sales", sale.id), { cancelled: true, cancelled_at: localDateTime(), status: "Annulée", cancel_reason: reason });
  if (shipment) batch.update(doc(db, "shipments", shipment.id), { status: "Annulée" });
  for (const l of lines) {
    if (l.product_id) addStockMove(batch, { kind: "products", articleId: String(l.product_id), qty: Number(l.qty), label: "Annulation vente", ref: sale.number ?? sale.id, uid });
  }
  await commitBatch(batch);
  logAction(uid, "vente_annulee", "sales", sale.id, { number: sale.number, reason });
}

/** Changement d'étape d'une expédition COD. Un retour remet les produits en stock. */
export async function updateShipment(sh: Shipment, patch: Partial<Shipment>, sale: Sale | null, lines: DocLine[], uid: string) {
  const batch = writeBatch(db);
  const p: Record<string, unknown> = { ...patch };
  if (patch.status === "Expédiée" && !sh.shipped_at) p.shipped_at = localDate();
  if (patch.status === "Livrée") { p.delivered_at = localDate(); if (patch.collected === undefined) p.collected = sh.cod_amount ?? 0; }
  if (patch.status === "Retournée" && sh.status !== "Retournée") {
    p.returned_at = localDate();
    p.collected = 0;
    for (const l of lines) {
      if (l.product_id) addStockMove(batch, { kind: "products", articleId: String(l.product_id), qty: Number(l.qty), label: "Retour COD", ref: sale?.number ?? String(sh.sale_id ?? sh.id), uid });
    }
  }
  batch.update(doc(db, "shipments", sh.id), clean(p));
  await commitBatch(batch);
}

/** Reversement du transporteur : les montants encaissés des colis livrés deviennent des paiements. */
export async function remitShipments(items: { shipment: Shipment; sale: Sale | null }[], date: string, uid: string) {
  const batch = writeBatch(db);
  let total = 0;
  for (const { shipment, sale } of items) {
    // Le client paie articles + frais de livraison ; le transporteur garde ses frais.
    const amount = round2(Number(shipment.collected ?? shipment.cod_amount ?? 0) - Number(shipment.delivery_fee ?? 0));
    total += amount;
    batch.update(doc(db, "shipments", shipment.id), { remitted_at: date });
    if (amount > 0) {
      batch.set(doc(db, "payments", nextId()), clean({
        number: nextDocNumber("paiement"), sale_id: sale ? Number(sale.id) : null, shipment_id: Number(shipment.id), invoice_id: null,
        client_id: sale?.client_id ?? null, amount, method: "COD (livraison)", date, reference: sale?.number ?? "", user_id: uid, company_id: COMPANY_ID,
      }));
    }
  }
  await commitBatch(batch);
  logAction(uid, "cod_reverse", "shipments", items.map((i) => i.shipment.id).join(","), { total, count: items.length });
  return round2(total);
}

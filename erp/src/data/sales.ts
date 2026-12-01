// Écritures des documents de vente : devis, commandes, factures, paiements, avoirs.
// Chaque opération est une écriture groupée (tout ou rien), qui fonctionne aussi hors ligne.

import { collection, doc, getDocs, increment, query, where, writeBatch, type WriteBatch } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { nextDocNumber, nextId } from "./device";
import { addStockMove, clean, commitBatch } from "./store";
import { logAction } from "./audit";
import { localDate, localDateTime } from "../domain/dates";
import { addDays, computeTotals, round2, statusAfterPayment, type SaleLine } from "../domain/sales";
import type { DocLine, Invoice, Order, Quote } from "./types";

/** Documents à lignes : collection des lignes et champ de liaison. */
export const LINES = {
  quotes: { col: "quote_items", fk: "quote_id" },
  orders: { col: "order_items", fk: "order_id" },
  invoices: { col: "invoice_lines", fk: "invoice_id" },
  credit_notes: { col: "credit_note_lines", fk: "credit_note_id" },
  sales: { col: "sale_items", fk: "sale_id" },
} as const;
export type DocCol = keyof typeof LINES;

/** Lignes d'un document, dans l'ordre. */
export async function fetchLines(docCol: DocCol, docId: string): Promise<DocLine[]> {
  const { col, fk } = LINES[docCol];
  const snap = await getDocs(query(collection(db, col), where(fk, "==", Number(docId))));
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<DocLine, "id">), id: d.id }))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id, "fr", { numeric: true }));
}

/** Remplace les lignes d'un document (suppression des anciennes, création des nouvelles). */
function writeLines(batch: WriteBatch, docCol: DocCol, docId: string, lines: SaleLine[], oldLineIds: string[] = []) {
  const { col, fk } = LINES[docCol];
  for (const id of oldLineIds) batch.delete(doc(db, col, id));
  lines.forEach((l, i) => {
    batch.set(doc(db, col, nextId()), clean({
      [fk]: Number(docId),
      product_id: l.product_id ?? null,
      description: l.description ?? "",
      qty: Number(l.qty),
      unit_price: Number(l.unit_price),
      ...(l.discount_pct ? { discount_pct: Number(l.discount_pct) } : {}),
      position: i,
      company_id: COMPANY_ID,
    }));
  });
}

const cleanLines = (lines: SaleLine[]) =>
  lines.filter((l) => (l.product_id || (l.description ?? "").trim()) && Number(l.qty) > 0);

export function validateLines(lines: SaleLine[]): string | null {
  const ok = cleanLines(lines);
  if (ok.length === 0) return "Ajoutez au moins une ligne (article ou désignation, quantité positive).";
  if (ok.some((l) => !(Number(l.unit_price) >= 0))) return "Un prix unitaire est invalide.";
  return null;
}

export interface DocHeader {
  client_id: number | null;
  date: string;
  discount_pct: number;
  tva_pct: number;
  notes: string;
  [k: string]: unknown;
}

// ---------------- Devis ----------------

export async function saveQuote(id: string | null, h: DocHeader, lines: SaleLine[], oldLineIds: string[] = []): Promise<string> {
  const ls = cleanLines(lines);
  const t = computeTotals(ls, h);
  const quoteId = id ?? nextId();
  const batch = writeBatch(db);
  const data = clean({ ...h, total_ht: t.total_ht, tva: t.tva, total: t.total_ttc });
  if (id) batch.update(doc(db, "quotes", id), data);
  else batch.set(doc(db, "quotes", quoteId), { ...data, number: nextDocNumber("devis"), status: "Brouillon", company_id: COMPANY_ID });
  writeLines(batch, "quotes", quoteId, ls, oldLineIds);
  await commitBatch(batch);
  return quoteId;
}

/** Transforme un devis accepté en commande (le devis passe à « Converti »). */
export async function convertQuoteToOrder(q: Quote, lines: DocLine[], uid: string): Promise<string> {
  const orderId = nextId();
  const number = nextDocNumber("commande");
  const batch = writeBatch(db);
  batch.set(doc(db, "orders", orderId), clean({
    number, client_id: q.client_id ?? null, date: localDate(), status: "Nouvelle", payment: "Crédit", channel: "Gros",
    discount_pct: q.discount_pct ?? 0, tva_pct: q.tva_pct ?? 0, tva: q.tva ?? 0, total_ht: q.total_ht ?? 0, total: q.total ?? 0,
    notes: q.notes ?? "", quote_id: Number(q.id), sale_id: null, company_id: COMPANY_ID,
  }));
  writeLines(batch, "orders", orderId, lines);
  batch.update(doc(db, "quotes", q.id), { status: "Converti", order_id: Number(orderId) });
  await commitBatch(batch);
  logAction(uid, "devis_converti", "quotes", q.id, { order: number });
  return orderId;
}

// ---------------- Commandes ----------------

export async function saveOrder(id: string | null, h: DocHeader, lines: SaleLine[], oldLineIds: string[] = []): Promise<string> {
  const ls = cleanLines(lines);
  const t = computeTotals(ls, h);
  const orderId = id ?? nextId();
  const batch = writeBatch(db);
  const data = clean({ ...h, total_ht: t.total_ht, tva: t.tva, total: t.total_ttc });
  if (id) batch.update(doc(db, "orders", id), data);
  else batch.set(doc(db, "orders", orderId), { ...data, number: nextDocNumber("commande"), status: "Nouvelle", sale_id: null, quote_id: null, company_id: COMPANY_ID });
  writeLines(batch, "orders", orderId, ls, oldLineIds);
  await commitBatch(batch);
  return orderId;
}

/** Livraison d'une commande : sortie de stock des produits finis (une seule fois) et statut « Livrée ». */
export async function deliverOrder(o: Order, lines: DocLine[], uid: string, withStock: boolean): Promise<void> {
  const batch = writeBatch(db);
  if (withStock && !o.stock_out) {
    for (const l of lines) {
      if (l.product_id && Number(l.qty) > 0) {
        addStockMove(batch, { kind: "products", articleId: String(l.product_id), qty: -Number(l.qty), label: "Livraison", ref: o.number ?? o.id, uid });
      }
    }
  }
  batch.update(doc(db, "orders", o.id), {
    status: "Livrée", delivered_at: localDateTime(), ...(withStock && !o.stock_out ? { stock_out: true } : {}),
  });
  await commitBatch(batch);
}

// ---------------- Factures ----------------

/** Crée un brouillon de facture à partir d'une commande (lignes reprises telles quelles). */
export async function invoiceFromOrder(o: Order, lines: DocLine[]): Promise<string> {
  const invoiceId = nextId();
  const t = computeTotals(lines, { discount_pct: o.discount_pct, tva_pct: o.tva_pct });
  const batch = writeBatch(db);
  batch.set(doc(db, "invoices", invoiceId), clean({
    number: "", client_id: o.client_id ?? null, order_id: Number(o.id), date: localDate(), status: "Brouillon",
    discount_pct: o.discount_pct ?? 0, tva_pct: o.tva_pct ?? 0, tva: t.tva, total_ht: t.total_ht, timbre: 0, total_ttc: t.total_ttc,
    paid: 0, notes: "", company_id: COMPANY_ID,
  }));
  writeLines(batch, "invoices", invoiceId, lines);
  batch.update(doc(db, "orders", o.id), { invoice_id: Number(invoiceId) });
  await commitBatch(batch);
  return invoiceId;
}

export async function saveInvoiceDraft(id: string | null, h: DocHeader & { timbre: number }, lines: SaleLine[], oldLineIds: string[] = []): Promise<string> {
  const ls = cleanLines(lines);
  const t = computeTotals(ls, h);
  const invoiceId = id ?? nextId();
  const batch = writeBatch(db);
  const data = clean({ ...h, total_ht: t.total_ht, tva: t.tva, timbre: t.timbre, total_ttc: t.total_ttc });
  if (id) batch.update(doc(db, "invoices", id), data);
  else batch.set(doc(db, "invoices", invoiceId), { ...data, number: "", status: "Brouillon", paid: 0, order_id: null, company_id: COMPANY_ID });
  writeLines(batch, "invoices", invoiceId, ls, oldLineIds);
  await commitBatch(batch);
  return invoiceId;
}

/** Validation : la facture reçoit son numéro définitif et n'est plus modifiable. */
export async function validateInvoice(inv: Invoice, paymentTermsDays: number, uid: string): Promise<string> {
  const number = nextDocNumber("facture");
  const date = localDate();
  const batch = writeBatch(db);
  batch.update(doc(db, "invoices", inv.id), {
    number, date, status: "Émise", validated_at: localDateTime(), due_date: addDays(date, paymentTermsDays || 0), paid: 0,
  });
  await commitBatch(batch);
  logAction(uid, "facture_validee", "invoices", inv.id, { number, total_ttc: inv.total_ttc });
  return number;
}

/** Encaissement d'une facture : ligne dans payments + montant payé et statut de la facture. */
export async function recordInvoicePayment(inv: Invoice, p: { amount: number; method: string; date: string; reference: string; notes: string }, uid: string) {
  const amount = round2(p.amount);
  if (!(amount > 0)) throw new Error("Le montant doit être positif.");
  const newPaid = round2(Number(inv.paid ?? 0) + amount);
  const batch = writeBatch(db);
  batch.set(doc(db, "payments", nextId()), clean({
    number: nextDocNumber("paiement"), invoice_id: Number(inv.id), client_id: inv.client_id ?? null, amount, method: p.method,
    date: p.date, reference: p.reference, notes: p.notes, user_id: uid, company_id: COMPANY_ID,
  }));
  batch.update(doc(db, "invoices", inv.id), { paid: increment(amount), status: statusAfterPayment(Number(inv.total_ttc ?? 0), newPaid) });
  await commitBatch(batch);
}

/** Suppression d'un paiement saisi par erreur (administration / comptabilité). */
export async function deletePayment(paymentId: string, amount: number, inv: Invoice | null, uid: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "payments", paymentId));
  if (inv && inv.status !== "Annulée" && inv.status !== "Brouillon") {
    const newPaid = round2(Math.max(Number(inv.paid ?? 0) - amount, 0));
    batch.update(doc(db, "invoices", inv.id), { paid: increment(-amount), status: statusAfterPayment(Number(inv.total_ttc ?? 0), newPaid) });
  }
  await commitBatch(batch);
  logAction(uid, "paiement_supprime", "payments", paymentId, { amount, invoice: inv?.number });
}

/** Annulation d'une facture validée : création d'un avoir du même montant (jamais modifiable). */
export async function cancelInvoiceWithCreditNote(inv: Invoice, lines: DocLine[], reason: string, uid: string): Promise<string> {
  const cnId = nextId();
  const number = nextDocNumber("avoir");
  const batch = writeBatch(db);
  batch.set(doc(db, "credit_notes", cnId), clean({
    number, invoice_id: Number(inv.id), client_id: inv.client_id ?? null, date: localDate(), reason,
    total_ht: inv.total_ht ?? 0, tva: inv.tva ?? 0, timbre: inv.timbre ?? 0, total_ttc: inv.total_ttc ?? 0, user_id: uid, company_id: COMPANY_ID,
  }));
  writeLines(batch, "credit_notes", cnId, lines);
  batch.update(doc(db, "invoices", inv.id), { status: "Annulée", cancelled_at: localDateTime(), cancel_reason: reason, credit_note_id: Number(cnId) });
  await commitBatch(batch);
  logAction(uid, "facture_annulee", "invoices", inv.id, { number: inv.number, avoir: number, reason });
  return number;
}

/** Suppression d'un document et de ses lignes (brouillons, devis). */
export async function deleteWithLines(docCol: DocCol, docId: string, lineIds: string[]) {
  const batch = writeBatch(db);
  for (const id of lineIds) batch.delete(doc(db, LINES[docCol].col, id));
  batch.delete(doc(db, docCol, docId));
  await commitBatch(batch);
}

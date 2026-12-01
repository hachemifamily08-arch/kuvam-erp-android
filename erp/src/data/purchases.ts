// Achats fournisseurs (bons d'achat), paiements fournisseurs, dépenses et pièces jointes (photos).

import { doc, getDoc, setDoc, writeBatch } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { nextDocNumber, nextId } from "./device";
import { addStockMove, clean, commitBatch } from "./store";
import { localDateTime } from "../domain/dates";
import { round2 } from "../domain/sales";
import type { Purchase, PurchaseLine } from "./types";

export const EXPENSE_CATEGORIES = [
  "Loyer", "Électricité / gaz / eau", "Transport / carburant", "Publicité (Meta…)", "Salaires / primes", "Entretien / réparation",
  "Outillage", "Téléphone / internet", "Impôts / taxes", "Frais bancaires", "Repas / divers", "Autre",
] as const;
export const SUPPLIER_PAYMENT_METHODS = ["Espèces", "Chèque", "Virement", "Versement CCP", "Autre"] as const;

/** Réduit une photo (bon, ticket) pour la stocker : JPEG ~1280 px, ~150-300 Ko. */
export async function compressPhoto(file: File, maxSide = 1280, quality = 0.6): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error("Image illisible."));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    let q = quality;
    let data = c.toDataURL("image/jpeg", q);
    while (data.length > 700_000 && q > 0.3) { q -= 0.1; data = c.toDataURL("image/jpeg", q); }
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadAttachment(id: string): Promise<string | null> {
  const s = await getDoc(doc(db, "attachments", id));
  return s.exists() ? (s.data().data as string) : null;
}

export interface PurchaseInput {
  supplier_id: number | null;
  date: string;
  reference: string;
  paid: number;
  payment_method: string;
  notes: string;
  received: boolean;
  photo: string | null;
}

export interface PurchaseLineInput {
  material_id: string | null;
  product_id: string | null;
  description: string;
  qty: number;
  unit_price: number;
}

/** Enregistre un bon d'achat ; s'il est reçu, les quantités entrent en stock (avec le prix d'achat). */
export async function createPurchase(input: PurchaseInput, lines: PurchaseLineInput[], uid: string): Promise<{ id: string; number: string }> {
  const ls = lines.filter((l) => (l.material_id || l.product_id || l.description.trim()) && l.qty > 0);
  if (ls.length === 0) throw new Error("Ajoutez au moins un article.");
  const id = nextId();
  const number = nextDocNumber("achat");
  const total = round2(ls.reduce((s, l) => s + l.qty * l.unit_price, 0));
  const batch = writeBatch(db);
  let photoId: string | null = null;
  if (input.photo) {
    photoId = nextId();
    batch.set(doc(db, "attachments", photoId), { data: input.photo, ref_col: "purchase_orders", ref_id: Number(id), created_at: localDateTime(), user_id: uid, company_id: COMPANY_ID });
  }
  batch.set(doc(db, "purchase_orders", id), clean({
    number, supplier_id: input.supplier_id, date: input.date, reference: input.reference, total, paid: round2(Math.min(input.paid, total)),
    payment_method: input.payment_method, received: input.received, received_at: input.received ? localDateTime() : null,
    photo_id: photoId, notes: input.notes, user_id: uid, company_id: COMPANY_ID,
  }));
  ls.forEach((l, i) => {
    batch.set(doc(db, "purchase_order_items", nextId()), clean({
      purchase_order_id: Number(id), material_id: l.material_id ? Number(l.material_id) : null, product_id: l.product_id ? Number(l.product_id) : null,
      description: l.description, qty: l.qty, unit_price: l.unit_price, position: i, company_id: COMPANY_ID,
    }));
    if (input.received && (l.material_id || l.product_id)) {
      addStockMove(batch, {
        kind: l.material_id ? "materials" : "products", articleId: (l.material_id ?? l.product_id)!, qty: l.qty,
        label: "Achat", ref: number, uid, // prix gardé sur la ligne d'achat (pas dans le journal lisible par tous)
      });
    }
  });
  await commitBatch(batch);
  return { id, number };
}

/** Réception d'un bon d'achat enregistré « commandé » : entrée en stock. */
export async function receivePurchase(p: Purchase, lines: PurchaseLine[], uid: string) {
  if (p.received) return;
  const batch = writeBatch(db);
  for (const l of lines) {
    if (l.material_id || l.product_id) {
      addStockMove(batch, {
        kind: l.material_id ? "materials" : "products", articleId: String(l.material_id ?? l.product_id), qty: Number(l.qty),
        label: "Achat", ref: p.number ?? p.id, uid,
      });
    }
  }
  batch.update(doc(db, "purchase_orders", p.id), { received: true, received_at: localDateTime() });
  await commitBatch(batch);
}

export async function paySupplier(input: { supplier_id: number | null; purchase_order_id: number | null; amount: number; method: string; date: string; reference: string }, uid: string) {
  if (!(input.amount > 0)) throw new Error("Le montant doit être positif.");
  const p = setDoc(doc(db, "supplier_payments", nextId()), clean({ ...input, amount: round2(input.amount), user_id: uid, company_id: COMPANY_ID }));
  if (navigator.onLine) await p; else p.catch((e) => console.error(e));
}

export async function createExpense(input: { date: string; category: string; amount: number; method: string; description: string; photo: string | null }, uid: string) {
  if (!(input.amount > 0)) throw new Error("Le montant doit être positif.");
  const id = nextId();
  const batch = writeBatch(db);
  let photoId: string | null = null;
  if (input.photo) {
    photoId = nextId();
    batch.set(doc(db, "attachments", photoId), { data: input.photo, ref_col: "expenses", ref_id: Number(id), created_at: localDateTime(), user_id: uid, company_id: COMPANY_ID });
  }
  batch.set(doc(db, "expenses", id), clean({
    number: nextDocNumber("depense"), date: input.date, category: input.category, amount: round2(input.amount), method: input.method,
    description: input.description, photo_id: photoId, user_id: uid, company_id: COMPANY_ID,
  }));
  await commitBatch(batch);
}

/** Solde dû à chaque fournisseur : achats − payé à l'achat − paiements ultérieurs. */
export function supplierBalances(purchases: { supplier_id?: number | null; total?: number; paid?: number }[], payments: { supplier_id?: number | null; amount: number }[]) {
  const m = new Map<string, { purchased: number; paid: number; due: number }>();
  const get = (id: string) => m.get(id) ?? { purchased: 0, paid: 0, due: 0 };
  for (const p of purchases) {
    const k = String(p.supplier_id ?? "");
    const v = get(k);
    v.purchased += Number(p.total ?? 0);
    v.paid += Number(p.paid ?? 0);
    m.set(k, v);
  }
  for (const p of payments) {
    const k = String(p.supplier_id ?? "");
    const v = get(k);
    v.paid += Number(p.amount);
    m.set(k, v);
  }
  for (const v of m.values()) { v.purchased = round2(v.purchased); v.paid = round2(v.paid); v.due = round2(v.purchased - v.paid); }
  return m;
}

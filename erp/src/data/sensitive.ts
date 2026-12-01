// Coûts de revient et salaires : rangés dans des collections réservées (product_costs, worker_pay)
// une fois l'ancien ERP Windows arrêté. Avant ce moment, ils restent dans les anciennes fiches
// (products.cost, materials.cost, workers.daily_rate) que l'ancien logiciel utilise encore.

import { deleteField, doc, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { commitBatch, useCollection, useDocument } from "./store";
import { logAction } from "./audit";
import { localDateTime } from "../domain/dates";
import type { Company, Material, Product, Worker } from "./types";

export interface Bascule {
  /** Date à laquelle les coûts ont quitté les fiches articles. */
  costsMoved: string | null;
  /** Date à laquelle les taux journaliers ont quitté les fiches employés. */
  payMoved: string | null;
  /** Date d'arrêt déclarée de l'ancien ERP Windows. */
  legacyStopped: string | null;
}

type CompanyBascule = Company & { costs_moved_at?: string; pay_moved_at?: string; legacy_erp_stopped_at?: string };

export function useBascule(): Bascule & { loading: boolean } {
  const c = useDocument<CompanyBascule>("companies", String(COMPANY_ID));
  return {
    loading: c.loading,
    costsMoved: c.item?.costs_moved_at ?? null,
    payMoved: c.item?.pay_moved_at ?? null,
    legacyStopped: c.item?.legacy_erp_stopped_at ?? null,
  };
}

interface CostDoc { id: string; cost?: number; kind?: string }
interface PayDoc { id: string; daily_rate?: number }

/** Coûts réservés (ADMIN, COMPTABILITE), par identifiant d'article. */
export function useCostMap(enabled: boolean): Map<string, number> {
  const q = useCollection<CostDoc>(enabled ? "product_costs" : null);
  const m = new Map<string, number>();
  for (const c of q.items) if (typeof c.cost === "number") m.set(c.id, c.cost);
  return m;
}

export function usePayMap(enabled: boolean): Map<string, number> {
  const q = useCollection<PayDoc>(enabled ? "worker_pay" : null);
  const m = new Map<string, number>();
  for (const p of q.items) if (typeof p.daily_rate === "number") m.set(p.id, p.daily_rate);
  return m;
}

/** Coût effectif : collection réservée d'abord, sinon l'ancien champ. */
export const effectiveCost = (a: { id: string; cost?: number }, costs: Map<string, number>) => costs.get(a.id) ?? a.cost;
export const effectiveRate = (w: { id: string; daily_rate?: number }, pay: Map<string, number>) => pay.get(w.id) ?? w.daily_rate;

export async function saveCost(kind: "products" | "materials", id: string, cost: number) {
  const p = setDoc(doc(db, "product_costs", id), { cost, kind, company_id: COMPANY_ID }, { merge: true });
  if (navigator.onLine) await p; else p.catch(() => {});
}

export async function savePay(workerId: string, dailyRate: number) {
  const p = setDoc(doc(db, "worker_pay", workerId), { daily_rate: dailyRate, company_id: COMPANY_ID }, { merge: true });
  if (navigator.onLine) await p; else p.catch(() => {});
}

/** Écritures groupées par paquets (limite Firestore : 500 opérations). */
async function inChunks<T>(items: T[], size: number, fill: (b: ReturnType<typeof writeBatch>, x: T) => void) {
  for (let i = 0; i < items.length; i += size) {
    const batch = writeBatch(db);
    for (const x of items.slice(i, i + size)) fill(batch, x);
    await commitBatch(batch);
  }
}

/** Déplace les coûts des fiches articles vers product_costs et les retire des fiches. */
export async function moveCosts(products: Product[], materials: Material[], uid: string): Promise<number> {
  if (!navigator.onLine) throw new Error("Une connexion Internet est nécessaire pour cette opération.");
  const items = [
    ...products.map((a) => ({ kind: "products" as const, a })),
    ...materials.map((a) => ({ kind: "materials" as const, a })),
  ].filter((x) => x.a.cost !== undefined);
  await inChunks(items, 200, (b, { kind, a }) => {
    b.set(doc(db, "product_costs", a.id), { cost: Number(a.cost ?? 0), kind, company_id: COMPANY_ID }, { merge: true });
    b.update(doc(db, kind, a.id), { cost: deleteField() });
  });
  await updateDoc(doc(db, "companies", String(COMPANY_ID)), { costs_moved_at: localDateTime() });
  logAction(uid, "bascule_couts", "product_costs", "*", { count: items.length });
  return items.length;
}

/** Déplace les taux journaliers des fiches employés vers worker_pay et les retire des fiches. */
export async function movePay(workers: Worker[], uid: string): Promise<number> {
  if (!navigator.onLine) throw new Error("Une connexion Internet est nécessaire pour cette opération.");
  const items = workers.filter((w) => w.daily_rate !== undefined);
  await inChunks(items, 200, (b, w) => {
    b.set(doc(db, "worker_pay", w.id), { daily_rate: Number(w.daily_rate ?? 0), company_id: COMPANY_ID }, { merge: true });
    b.update(doc(db, "workers", w.id), { daily_rate: deleteField() });
  });
  await updateDoc(doc(db, "companies", String(COMPANY_ID)), { pay_moved_at: localDateTime() });
  logAction(uid, "bascule_salaires", "worker_pay", "*", { count: items.length });
  return items.length;
}

export async function declareLegacyStopped(uid: string, value: boolean) {
  await updateDoc(doc(db, "companies", String(COMPANY_ID)), { legacy_erp_stopped_at: value ? localDateTime() : deleteField() });
  logAction(uid, value ? "ancien_erp_arrete" : "ancien_erp_relance", "companies", String(COMPANY_ID));
}

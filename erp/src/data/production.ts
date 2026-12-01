// Fabrication : création des tâches d'atelier à partir des gammes, avancement, entrée en stock.

import { doc, writeBatch } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { nextId } from "./device";
import { addStockMove, clean, commitBatch } from "./store";
import { localDate, localDateTime } from "../domain/dates";
import type { BomLine, DocLine, Order, ProcessStep, Product, Task } from "./types";

/** Tâches à créer pour une commande : une par étape de gamme et par produit. */
export function planTasks(order: Order, lines: DocLine[], products: Product[], steps: ProcessStep[]) {
  const out: Omit<Task, "id">[] = [];
  const missing: string[] = [];
  for (const l of lines) {
    if (!l.product_id) continue;
    const p = products.find((x) => x.id === String(l.product_id));
    const gamme = steps.filter((s) => String(s.product_id) === String(l.product_id)).sort((a, b) => a.position - b.position);
    if (gamme.length === 0) {
      missing.push(p?.name ?? `Article ${l.product_id}`);
      continue;
    }
    for (const s of gamme) {
      out.push({
        order_id: Number(order.id), order_number: order.number ?? "", product_id: Number(l.product_id), product_name: p?.name ?? "",
        qty: Number(l.qty), position: s.position, step_name: s.name, status: "À faire", worker_id: null, started: null, done: null,
      } as Omit<Task, "id">);
    }
  }
  return { tasks: out, missing };
}

export async function launchProduction(order: Order, tasks: Omit<Task, "id">[], setStatus: boolean) {
  const batch = writeBatch(db);
  for (const t of tasks) batch.set(doc(db, "tasks", nextId()), clean({ ...t, company_id: COMPANY_ID } as Record<string, unknown>));
  if (setStatus) batch.update(doc(db, "orders", order.id), { status: "En fabrication" });
  await commitBatch(batch);
}

export async function setTaskStatus(task: Task, status: "À faire" | "En cours" | "Fait", workerId?: number | null) {
  const now = localDateTime();
  const patch: Record<string, unknown> = { status };
  if (status === "En cours") { patch.started = task.started ?? now; patch.started_ts = Date.now(); patch.done = null; patch.done_ts = null; }
  if (status === "Fait") { patch.started = task.started ?? now; patch.done = now; patch.done_ts = Date.now(); }
  if (status === "À faire") { patch.started = null; patch.done = null; patch.started_ts = null; patch.done_ts = null; }
  if (workerId !== undefined) patch.worker_id = workerId;
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", task.id), patch);
  await commitBatch(batch);
}

/** Matières consommées pour fabriquer qty unités d'un produit (selon sa nomenclature). */
export function materialNeeds(productId: string, qty: number, bom: BomLine[]) {
  return bom
    .filter((b) => String(b.product_id) === productId)
    .map((b) => ({ material_id: String(b.material_id), qty: Math.round(Number(b.qty) * qty * 1000) / 1000 }))
    .filter((x) => x.qty > 0);
}

/** Fin de fabrication : entrée des produits finis, sortie des matières, commande « Prête ». */
export async function recordProduction(order: Order, produced: { product_id: string; qty: number }[], bom: BomLine[], consume: boolean, uid: string) {
  const batch = writeBatch(db);
  const ref = order.number ?? order.id;
  for (const p of produced) {
    if (!(p.qty > 0)) continue;
    addStockMove(batch, { kind: "products", articleId: p.product_id, qty: p.qty, label: "Production", ref, uid });
    if (consume) {
      for (const m of materialNeeds(p.product_id, p.qty, bom)) {
        addStockMove(batch, { kind: "materials", articleId: m.material_id, qty: -m.qty, label: "Consommation", ref, uid });
      }
    }
  }
  batch.update(doc(db, "orders", order.id), {
    produced: true, produced_at: localDateTime(),
    ...(order.status !== "Livrée" && order.status !== "Annulée" ? { status: "Prête" } : {}),
  });
  await commitBatch(batch);
}

export async function setTaskWorker(task: Task, workerId: number | null) {
  // Une tâche attribuée sans date va dans le planning du jour.
  const patch: Record<string, unknown> = { worker_id: workerId };
  if (workerId && !task.planned_date) patch.planned_date = localDate();
  if (workerId && String(task.worker_id ?? "") !== String(workerId)) patch.assigned_ts = Date.now(); // alerte l'ouvrier
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", task.id), patch);
  await commitBatch(batch);
}

/** Change le jour prévu d'une tâche dans le planning (null = pas de date). */
export async function setTaskDate(task: Task, date: string | null) {
  const batch = writeBatch(db);
  const patch: Record<string, unknown> = { planned_date: date || null };
  if (date && task.worker_id && date !== task.planned_date) patch.assigned_ts = Date.now(); // jour changé : l'ouvrier est prévenu
  batch.update(doc(db, "tasks", task.id), patch);
  await commitBatch(batch);
}

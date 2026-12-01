// Alertes de l'atelier : « tâche attribuée » (pour l'ouvrier) et « tâche démarrée / terminée » (pour le patron).
// Les événements sont lus dans les tâches elles-mêmes (horodatages en millisecondes), sans serveur :
// chaque téléphone affiche ce qui s'est passé depuis la dernière fois qu'il a regardé.

import type { Task, Worker } from "../data/types";

export interface AlertEvent { id: string; ts: number; title: string; body: string }

const dm = (d?: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const what = (t: Task) => `${t.step_name ?? "Tâche"} — ${t.product_name ?? ""}${t.qty ? ` × ${t.qty}` : ""}${t.order_number ? ` (${t.order_number})` : ""}`;

/** Tâches qu'on vient de m'attribuer (téléphone d'un ouvrier). */
export function assignmentEvents(tasks: Task[], workerId: string): AlertEvent[] {
  return tasks
    .filter((t) => t.assigned_ts && String(t.worker_id ?? "") === workerId && t.status !== "Fait")
    .map((t) => ({
      id: `a-${t.id}-${t.assigned_ts}`,
      ts: t.assigned_ts!,
      title: "Nouvelle tâche",
      body: `${what(t)}${t.planned_date ? ` · prévue le ${dm(t.planned_date)}` : ""}`,
    }));
}

/** Démarrages et fins de tâches (téléphone du patron). */
export function progressEvents(tasks: Task[], workers: Worker[]): AlertEvent[] {
  const name = (t: Task) => workers.find((w) => w.id === String(t.worker_id ?? ""))?.name ?? "Un ouvrier";
  const out: AlertEvent[] = [];
  for (const t of tasks) {
    if (t.started_ts && t.status === "En cours") out.push({ id: `s-${t.id}-${t.started_ts}`, ts: t.started_ts, title: `${name(t)} a démarré`, body: what(t) });
    if (t.done_ts && t.status === "Fait") out.push({ id: `d-${t.id}-${t.done_ts}`, ts: t.done_ts, title: `${name(t)} a terminé`, body: what(t) });
  }
  return out;
}

/** Événements plus récents que `seen`, du plus récent au plus ancien. */
export function freshEvents(events: AlertEvent[], seen: number): AlertEvent[] {
  return events.filter((e) => e.ts > seen).sort((a, b) => b.ts - a.ts);
}

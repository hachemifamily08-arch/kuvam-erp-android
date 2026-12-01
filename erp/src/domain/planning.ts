// Planning du jour d'un ouvrier : les tâches prévues aujourd'hui, plus celles des jours passés
// qui ne sont pas finies (reportées). Une tâche attribuée sans date compte pour aujourd'hui.

export interface PlanTask {
  id: string;
  worker_id?: number | string | null;
  planned_date?: string | null;
  status?: string;
  done?: string | null;
  order_id?: number | string;
  position?: number;
}

export function dayPlan<T extends PlanTask>(tasks: T[], workerId: string, today: string): T[] {
  const mine = tasks.filter((t) => String(t.worker_id ?? "") === workerId);
  const inPlan = mine.filter((t) => {
    const d = t.planned_date || "";
    if (t.status === "Fait") return d === today || (!d && (t.done ?? "").startsWith(today)) || (d < today && (t.done ?? "").startsWith(today));
    return !d || d <= today;
  });
  return inPlan.sort((a, b) =>
    Number(a.status === "Fait") - Number(b.status === "Fait")
    || (a.planned_date || today).localeCompare(b.planned_date || today)
    || String(a.order_id ?? "").localeCompare(String(b.order_id ?? ""), "fr", { numeric: true })
    || (a.position ?? 0) - (b.position ?? 0));
}

/** Tâche prévue un jour passé et toujours pas finie. */
export const isLate = (t: PlanTask, today: string) => t.status !== "Fait" && !!t.planned_date && t.planned_date < today;

export function planProgress(plan: PlanTask[]) {
  const done = plan.filter((t) => t.status === "Fait").length;
  return { done, total: plan.length, pct: plan.length ? Math.round((done / plan.length) * 100) : 0 };
}

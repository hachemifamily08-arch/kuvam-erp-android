// Moteur de planification de l'atelier (pur, sans base de données : testé à part).
//
// Principe :
//  - Le temps est compté en « minutes ouvrées » à partir d'une date de départ (axe continu qui saute
//    les nuits, les jours non travaillés et les fermetures). Une tâche de 10 h peut donc s'étaler sur deux jours.
//  - Chaque poste a une capacité (nombre de machines/personnes en parallèle = « couloirs »).
//  - Les étapes d'un même article s'enchaînent dans l'ordre ; chaque étape prend le premier créneau
//    libre assez long sur un couloir de son poste, après la fin de l'étape précédente.
//  - Avant de planifier, on vérifie les matières (stock − réservations des autres commandes).

export interface Calendar { days: number[]; start: string; end: string; closures?: string[] } // days : 0 = dimanche … 6 = samedi

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const pad = (n: number) => String(n).padStart(2, "0");
const addDays = (date: string, n: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export class WorkClock {
  private open: number; private close: number; private perDay: number; private closures: Set<string>;
  constructor(private cal: Calendar, private origin: string) {
    this.open = toMin(cal.start); this.close = toMin(cal.end); this.perDay = this.close - this.open;
    if (this.perDay <= 0 || !cal.days.length) throw new Error("Horaires de l'atelier invalides.");
    this.closures = new Set(cal.closures ?? []);
  }
  isWorkday(date: string) { return this.cal.days.includes(weekday(date)) && !this.closures.has(date); }

  /** « AAAA-MM-JJTHH:MM » → minutes ouvrées depuis l'origine (un moment hors horaires est ramené au prochain moment ouvré). */
  toWork(dt: string): number {
    const date = dt.slice(0, 10); let t = toMin(dt.slice(11, 16) || "00:00");
    if (date < this.origin) return 0;
    let w = 0;
    for (let d = this.origin; d < date; d = addDays(d, 1)) if (this.isWorkday(d)) w += this.perDay;
    if (!this.isWorkday(date)) return w;
    t = Math.min(Math.max(t, this.open), this.close);
    return w + (t - this.open);
  }

  /** Minutes ouvrées → « AAAA-MM-JJTHH:MM ». `asEnd` : une fin pile en fin de journée reste ce jour-là. */
  toDate(w: number, asEnd = false): string {
    let d = this.origin; let rest = Math.max(0, Math.round(w)); let guard = 0;
    for (;;) {
      if (++guard > 5000) throw new Error("Planning trop lointain.");
      if (this.isWorkday(d)) {
        if (rest < this.perDay || (asEnd && rest === this.perDay)) { const t = this.open + rest; return `${d}T${pad(Math.floor(t / 60))}:${pad(t % 60)}`; }
        rest -= this.perDay;
      }
      d = addDays(d, 1);
    }
  }
}

export interface Busy { workstation_id: number; lane: number; start_w: number; end_w: number }
export interface Station { id: number; name: string; capacity: number }
export interface Step { position: number; step_name: string; workstation_id: number; setup_min: number; minutes_per_unit: number }
export interface PlanLine { order_line_id: number; product_id: number; label: string; qty: number; steps: Step[] }
export interface PlannedTask {
  order_line_id: number; product_id: number; step_position: number; step_name: string; workstation_id: number; lane: number;
  qty: number; duration_min: number; start_w: number; end_w: number; planned_start: string; planned_end: string; waited_min: number;
}

export const stepDuration = (s: Step, qty: number) => Math.max(1, Math.ceil(s.setup_min + s.minutes_per_unit * qty));

/** Premier créneau libre d'au moins `dur` minutes, à partir de `from`, sur l'un des couloirs. */
export function earliestSlot(busy: Busy[], station: Station, from: number, dur: number) {
  let best: { lane: number; start: number } | null = null;
  for (let lane = 0; lane < Math.max(1, station.capacity); lane++) {
    const occ = busy.filter((b) => b.workstation_id === station.id && b.lane === lane && b.end_w > from).sort((a, b) => a.start_w - b.start_w);
    let t = from;
    for (const b of occ) { if (b.start_w >= t + dur) break; t = Math.max(t, b.end_w); }
    if (!best || t < best.start) best = { lane, start: t };
  }
  return best!;
}

export interface ScheduleResult { tasks: PlannedTask[]; start: string; end: string; bottleneck: { station: string; until: string; waited_min: number } | null }

/** Place toutes les étapes d'une commande. `busy` = tâches déjà planifiées (non faites). */
export function scheduleOrder(lines: PlanLine[], stations: Station[], busy: Busy[], clock: WorkClock, nowW: number, priorityStart = nowW): ScheduleResult {
  const occ = [...busy];
  const tasks: PlannedTask[] = [];
  let bottleneck: ScheduleResult["bottleneck"] = null;
  for (const line of lines) {
    let ready = Math.max(nowW, priorityStart);
    for (const s of [...line.steps].sort((a, b) => a.position - b.position)) {
      const st = stations.find((x) => x.id === s.workstation_id);
      if (!st) throw new Error(`Poste inconnu pour l'étape « ${s.step_name} ».`);
      const dur = stepDuration(s, line.qty);
      const slot = earliestSlot(occ, st, ready, dur);
      const waited = slot.start - ready;
      const t: PlannedTask = {
        order_line_id: line.order_line_id, product_id: line.product_id, step_position: s.position, step_name: s.step_name,
        workstation_id: st.id, lane: slot.lane, qty: line.qty, duration_min: dur, start_w: slot.start, end_w: slot.start + dur,
        planned_start: clock.toDate(slot.start), planned_end: clock.toDate(slot.start + dur, true), waited_min: waited,
      };
      tasks.push(t); occ.push(t);
      if (waited > 0 && (!bottleneck || waited > bottleneck.waited_min)) bottleneck = { station: st.name, until: clock.toDate(slot.start), waited_min: waited };
      ready = t.end_w;
    }
  }
  if (!tasks.length) return { tasks, start: clock.toDate(nowW), end: clock.toDate(nowW, true), bottleneck: null };
  return {
    tasks, bottleneck,
    start: clock.toDate(Math.min(...tasks.map((t) => t.start_w))),
    end: clock.toDate(Math.max(...tasks.map((t) => t.end_w)), true),
  };
}

// ---------- Matières ----------

export interface BomLine { product_id: number; material_id: number; qty: number }
export interface MaterialStock { id: number; name: string; unit: string; stock: number; reserved: number }
export interface Shortage { material_id: number; name: string; unit: string; needed: number; available: number; missing: number }

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Besoins en matières pour fabriquer les quantités demandées (par produit). */
export function materialNeeds(make: { product_id: number; qty: number }[], bom: BomLine[]) {
  const need = new Map<number, number>();
  for (const m of make) for (const b of bom.filter((x) => x.product_id === m.product_id)) need.set(b.material_id, round3((need.get(b.material_id) ?? 0) + b.qty * m.qty));
  return need;
}

export function shortages(need: Map<number, number>, stock: MaterialStock[]): Shortage[] {
  const out: Shortage[] = [];
  for (const [id, qty] of need) {
    const m = stock.find((s) => s.id === id);
    const available = round3(m ? m.stock - m.reserved : 0);
    if (available + 1e-9 < qty) out.push({ material_id: id, name: m?.name ?? `Matière #${id}`, unit: m?.unit ?? "", needed: qty, available: Math.max(0, available), missing: round3(qty - Math.max(0, available)) });
  }
  return out;
}

/** Combien d'unités prendre dans le stock de produits finis, et combien fabriquer. */
export function splitFinished<L extends { product_id: number; qty: number }>(lines: L[], finished: Map<number, number>) {
  const left = new Map(finished);
  return lines.map((l) => {
    const take = Math.min(l.qty, Math.max(0, Math.floor(left.get(l.product_id) ?? 0)));
    left.set(l.product_id, (left.get(l.product_id) ?? 0) - take);
    return { ...l, from_stock: take, to_make: l.qty - take };
  });
}

/** Décision complète pour une commande confirmée. */
export type Decision =
  | { status: "Prête"; note: string }
  | { status: "En attente matière"; note: string; shortages: Shortage[] }
  | { status: "Planifiée" | "En attente"; note: string; schedule: ScheduleResult; needs: Map<number, number> };

const fmt = (dt: string) => `${dt.slice(8, 10)}/${dt.slice(5, 7)} à ${dt.slice(11, 16)}`;
const fr = (n: number) => String(n).replace(".", ",");
const fmtMissing = (s: Shortage) => `${s.name} : manque ${fr(s.missing)} ${s.unit}`.trim();

export function decide(input: {
  lines: { order_line_id: number; product_id: number | null; label: string; qty: number }[];
  finished: Map<number, number>; bom: BomLine[]; materials: MaterialStock[];
  routings: Map<number, Step[]>; stations: Station[]; busy: Busy[]; clock: WorkClock; nowW: number;
  waitThresholdMin?: number;
}): Decision {
  const known = input.lines.filter((l) => l.product_id != null) as { order_line_id: number; product_id: number; label: string; qty: number }[];
  const unknown = input.lines.filter((l) => l.product_id == null);
  if (unknown.length) throw new Error(`Article sans fiche produit : ${unknown.map((u) => u.label).join(", ")}. Reliez-le à un produit pour pouvoir planifier.`);
  const split = splitFinished(known, input.finished);
  const toMake = split.filter((l) => l.to_make > 0);
  if (!toMake.length) return { status: "Prête", note: "Tout est en stock de produits finis." };

  const needs = materialNeeds(toMake.map((l) => ({ product_id: l.product_id, qty: l.to_make })), input.bom);
  const short = shortages(needs, input.materials);
  if (short.length) return { status: "En attente matière", note: `Matière manquante — ${short.map(fmtMissing).join(" ; ")}`, shortages: short };

  const noRoute = toMake.filter((l) => !(input.routings.get(l.product_id) ?? []).length);
  if (noRoute.length) throw new Error(`Aucune étape de fabrication définie pour : ${noRoute.map((l) => l.label).join(", ")}.`);
  const plan = scheduleOrder(
    toMake.map((l) => ({ order_line_id: l.order_line_id, product_id: l.product_id, label: l.label, qty: l.to_make, steps: input.routings.get(l.product_id)! })),
    input.stations, input.busy, input.clock, input.nowW,
  );
  const threshold = input.waitThresholdMin ?? 60;
  if (plan.bottleneck && plan.bottleneck.waited_min > threshold)
    return { status: "En attente", note: `En attente — ${plan.bottleneck.station} occupée jusqu'au ${fmt(plan.bottleneck.until)}. Fin prévue le ${fmt(plan.end)}.`, schedule: plan, needs };
  return { status: "Planifiée", note: `Planifiée du ${fmt(plan.start)} au ${fmt(plan.end)}.`, schedule: plan, needs };
}

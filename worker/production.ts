// Fabrication : postes, matières, produits (nomenclature + étapes), planification automatique et tâches.

import { Hono } from "hono";
import type { AppEnv, C } from "./env";
import { guard, Invalid, nowDz, runTasks, writeProduction } from "./domain";
import { decide, WorkClock, type BomLine, type Busy, type Calendar, type MaterialStock, type Step } from "./planner";

export const production = new Hono<AppEnv>();

const num = (v: unknown, min = 0, max = 1e9) => { const n = Number(v); if (!Number.isFinite(n) || n < min || n > max) throw new Invalid("Nombre invalide."); return n; };
const txt = (v: unknown, max = 120) => { const s = typeof v === "string" ? v.trim().slice(0, max) : ""; if (!s) throw new Invalid("Nom obligatoire."); return s; };
const log = (c: C, action: string, entity: string, id: number | null, details?: unknown) =>
  c.env.DB.prepare("INSERT INTO audit_log (user_id, action, entity, entity_id, details) VALUES (?,?,?,?,?)").bind(c.get("user").id, action, entity, id, details === undefined ? null : JSON.stringify(details));

// ---------- Calendrier de l'atelier ----------

async function loadCalendar(db: D1Database): Promise<Calendar> {
  const raw = await db.prepare("SELECT value FROM settings WHERE key = 'calendar'").first<string>("value");
  const cal = JSON.parse(raw ?? '{"days":[6,0,1,2,3,4],"start":"08:00","end":"16:30"}') as Calendar;
  const { results } = await db.prepare("SELECT date FROM closures WHERE date >= date('now','-1 day')").all<{ date: string }>();
  return { ...cal, closures: results.map((r) => r.date) };
}

production.get("/calendar", async (c) => {
  const cal = await loadCalendar(c.env.DB);
  const { results } = await c.env.DB.prepare("SELECT * FROM closures WHERE date >= date('now','-1 day') ORDER BY date").all();
  return c.json({ ...cal, closures: results });
});

production.put("/calendar", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const b = await c.req.json<Calendar>();
  const days = Array.isArray(b.days) ? [...new Set(b.days.map(Number).filter((d) => d >= 0 && d <= 6))] : [];
  if (!days.length) throw new Invalid("Choisissez au moins un jour travaillé.");
  if (!/^\d{2}:\d{2}$/.test(b.start) || !/^\d{2}:\d{2}$/.test(b.end) || b.start >= b.end) throw new Invalid("Horaires invalides.");
  await c.env.DB.batch([c.env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('calendar', ?)").bind(JSON.stringify({ days, start: b.start, end: b.end })), log(c, "modification", "calendar", null, { days, start: b.start, end: b.end })]);
  return c.json({ ok: true });
});

production.post("/closures", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const b = await c.req.json<{ date: string; label?: string }>();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date ?? "")) throw new Invalid("Date invalide.");
  await c.env.DB.prepare("INSERT OR REPLACE INTO closures (date, label) VALUES (?,?)").bind(b.date, (b.label ?? "").slice(0, 80) || null).run();
  return c.json({ ok: true });
});
production.delete("/closures/:date", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  await c.env.DB.prepare("DELETE FROM closures WHERE date = ?").bind(c.req.param("date")).run();
  return c.json({ ok: true });
});

// ---------- Postes de travail ----------

production.get("/workstations", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT w.*, (SELECT COALESCE(SUM(duration_min),0) FROM tasks t WHERE t.workstation_id = w.id AND t.status != 'Faite') AS load_min,
            (SELECT MAX(planned_end) FROM tasks t WHERE t.workstation_id = w.id AND t.status != 'Faite') AS busy_until
     FROM workstations w ORDER BY w.position, w.name`).all();
  return c.json(results);
});
production.post("/workstations", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const b = await c.req.json<Record<string, unknown>>();
  const r = await c.env.DB.prepare("INSERT INTO workstations (name, capacity, position) VALUES (?,?,?)").bind(txt(b.name), num(b.capacity ?? 1, 1, 20), num(b.position ?? 0, 0, 999)).run();
  return c.json({ id: r.meta.last_row_id });
});
production.patch("/workstations/:id", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const b = await c.req.json<Record<string, unknown>>();
  await c.env.DB.prepare("UPDATE workstations SET name=?, capacity=?, position=?, active=? WHERE id=?")
    .bind(txt(b.name), num(b.capacity, 1, 20), num(b.position ?? 0, 0, 999), b.active === false ? 0 : 1, Number(c.req.param("id"))).run();
  return c.json({ ok: true });
});

// ---------- Matières ----------

production.get("/materials", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT m.*, COALESCE((SELECT SUM(qty) FROM reservations r WHERE r.material_id = m.id),0) AS reserved FROM materials m ORDER BY m.name COLLATE NOCASE`).all();
  const money = c.get("user").role !== "ATELIER";
  return c.json(money ? results : results.map((m) => ({ ...m, cost: null })));
});
production.post("/materials", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const b = await c.req.json<Record<string, unknown>>();
  const r = await c.env.DB.prepare("INSERT INTO materials (name, unit, stock, min_stock, cost, supplier) VALUES (?,?,?,?,?,?)")
    .bind(txt(b.name), txt(b.unit ?? "pièce", 20), num(b.stock ?? 0), num(b.min_stock ?? 0), Math.round(num(b.cost ?? 0)), typeof b.supplier === "string" ? b.supplier.slice(0, 120) || null : null).run();
  return c.json({ id: r.meta.last_row_id });
});
production.patch("/materials/:id", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const b = await c.req.json<Record<string, unknown>>();
  await c.env.DB.prepare("UPDATE materials SET name=?, unit=?, min_stock=?, cost=?, supplier=?, active=? WHERE id=?")
    .bind(txt(b.name), txt(b.unit, 20), num(b.min_stock ?? 0), Math.round(num(b.cost ?? 0)), typeof b.supplier === "string" ? b.supplier.slice(0, 120) || null : null, b.active === false ? 0 : 1, Number(c.req.param("id"))).run();
  return c.json({ ok: true });
});

/** Entrée ou correction de stock (réception fournisseur, inventaire). Relance les commandes qui attendaient. */
production.post("/materials/:id/stock", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const id = Number(c.req.param("id"));
  const b = await c.req.json<{ delta: number; reason?: string }>();
  const delta = num(b.delta, -1e7, 1e7); if (!delta) throw new Invalid("Quantité nulle.");
  const reason = ["Réception", "Inventaire", "Casse", "Correction"].includes(String(b.reason)) ? String(b.reason) : "Réception";
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE materials SET stock = stock + ? WHERE id = ?").bind(delta, id),
    c.env.DB.prepare("INSERT INTO stock_moves (material_id, delta, reason, user_id) VALUES (?,?,?,?)").bind(id, delta, reason, c.get("user").id),
  ]);
  const replanned = delta > 0 ? await retryWaiting(c) : [];
  return c.json({ ok: true, replanned });
});

// ---------- Produits : nomenclature et étapes ----------

production.get("/products", async (c) => {
  const db = c.env.DB;
  type Row = Record<string, unknown>;
  const [p, b, r] = await db.batch<Row>([
    db.prepare("SELECT * FROM products ORDER BY name COLLATE NOCASE"),
    db.prepare("SELECT b.*, m.name AS material_name, m.unit FROM bom b JOIN materials m ON m.id = b.material_id"),
    db.prepare("SELECT r.*, w.name AS workstation_name FROM routing r JOIN workstations w ON w.id = r.workstation_id ORDER BY r.position"),
  ]);
  const money = c.get("user").role !== "ATELIER";
  return c.json(p.results.map((x) => ({
    ...x, price: money ? x.price : null,
    bom: b.results.filter((y) => y.product_id === x.id),
    routing: r.results.filter((y) => y.product_id === x.id),
  })));
});

interface ProductBody { name: string; variante_id?: number | null; finished_stock?: number; price?: number; active?: boolean; bom?: { material_id: number; qty: number }[]; routing?: { step_name: string; workstation_id: number; setup_min: number; minutes_per_unit: number }[] }

function productStmts(db: D1Database, id: number, b: ProductBody) {
  const bom = (b.bom ?? []).filter((x) => Number(x.material_id) > 0 && Number(x.qty) > 0);
  const routing = (b.routing ?? []).filter((x) => String(x.step_name ?? "").trim() && Number(x.workstation_id) > 0);
  if (new Set(bom.map((x) => Number(x.material_id))).size !== bom.length) throw new Invalid("Une matière apparaît deux fois dans la nomenclature.");
  return [
    db.prepare("DELETE FROM bom WHERE product_id = ?").bind(id),
    db.prepare("DELETE FROM routing WHERE product_id = ?").bind(id),
    ...bom.map((x) => db.prepare("INSERT INTO bom (product_id, material_id, qty) VALUES (?,?,?)").bind(id, Number(x.material_id), num(x.qty, 0.0001))),
    ...routing.map((x, i) => db.prepare("INSERT INTO routing (product_id, position, step_name, workstation_id, setup_min, minutes_per_unit) VALUES (?,?,?,?,?,?)")
      .bind(id, i + 1, txt(x.step_name, 80), Number(x.workstation_id), Math.round(num(x.setup_min ?? 0, 0, 10000)), num(x.minutes_per_unit ?? 0, 0, 100000))),
  ];
}

production.post("/products", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const b = await c.req.json<ProductBody>();
  const r = await c.env.DB.prepare("INSERT INTO products (name, variante_id, finished_stock, price) VALUES (?,?,?,?)")
    .bind(txt(b.name), b.variante_id || null, Math.round(num(b.finished_stock ?? 0)), Math.round(num(b.price ?? 0))).run();
  const id = Number(r.meta.last_row_id);
  await c.env.DB.batch(productStmts(c.env.DB, id, b));
  return c.json({ id });
});
production.put("/products/:id", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  const id = Number(c.req.param("id")); const b = await c.req.json<ProductBody>();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE products SET name=?, variante_id=?, finished_stock=?, price=?, active=? WHERE id=?")
      .bind(txt(b.name), b.variante_id || null, Math.round(num(b.finished_stock ?? 0)), Math.round(num(b.price ?? 0)), b.active === false ? 0 : 1, id),
    ...productStmts(c.env.DB, id, b),
  ]);
  return c.json({ ok: true });
});

// ---------- Planification ----------

/** Annule la planification d'une commande : tâches non commencées, réservations, produits finis pris. */
export const releaseStmts = (db: D1Database, orderId: number) => [
  db.prepare(`UPDATE products SET finished_stock = finished_stock + COALESCE((SELECT SUM(from_stock) FROM order_lines l WHERE l.order_id = ? AND l.product_id = products.id),0)
              WHERE id IN (SELECT product_id FROM order_lines WHERE order_id = ? AND from_stock > 0)`).bind(orderId, orderId),
  db.prepare("UPDATE order_lines SET from_stock = 0 WHERE order_id = ?").bind(orderId),
  db.prepare("DELETE FROM tasks WHERE order_id = ?").bind(orderId),
  db.prepare("DELETE FROM reservations WHERE order_id = ?").bind(orderId),
];

const PLANNABLE = ["Confirmée", "En attente matière", "En attente", "Planifiée"];

/** Confirme / replanifie une commande. Renvoie la décision prise. */
export async function planOrder(c: C, orderId: number) {
  const db = c.env.DB;
  const order = await db.prepare("SELECT id, status FROM orders WHERE id = ?").bind(orderId).first<{ id: number; status: string }>();
  if (!order) throw new Invalid("Commande introuvable.");
  if (!["Nouvelle", ...PLANNABLE].includes(order.status)) throw new Invalid(`Commande « ${order.status} » : elle ne peut pas être (re)planifiée.`);
  await db.batch(releaseStmts(db, orderId));

  const today = nowDz().slice(0, 10);
  const cal = await loadCalendar(db);
  const clock = new WorkClock(cal, today);
  const nowW = clock.toWork(nowDz());
  const [lines, finished, bom, mats, routing, stations, busy] = await db.batch([
    db.prepare("SELECT id, product_id, label, qty FROM order_lines WHERE order_id = ? ORDER BY position").bind(orderId),
    db.prepare("SELECT id, finished_stock FROM products"),
    db.prepare("SELECT product_id, material_id, qty FROM bom"),
    db.prepare("SELECT m.id, m.name, m.unit, m.stock, COALESCE((SELECT SUM(qty) FROM reservations r WHERE r.material_id = m.id AND r.order_id != ?),0) AS reserved FROM materials m").bind(orderId),
    db.prepare("SELECT product_id, position, step_name, workstation_id, setup_min, minutes_per_unit FROM routing ORDER BY product_id, position"),
    db.prepare("SELECT id, name, capacity FROM workstations WHERE active = 1"),
    db.prepare("SELECT workstation_id, lane, planned_start, planned_end FROM tasks WHERE status != 'Faite' AND order_id != ?").bind(orderId),
  ]);
  const routings = new Map<number, Step[]>();
  for (const r of routing.results as (Step & { product_id: number })[]) routings.set(r.product_id, [...(routings.get(r.product_id) ?? []), r]);
  const busyW: Busy[] = (busy.results as { workstation_id: number; lane: number; planned_start: string; planned_end: string }[])
    .map((t) => ({ workstation_id: t.workstation_id, lane: t.lane, start_w: clock.toWork(t.planned_start), end_w: clock.toWork(t.planned_end) }));
  const ol = lines.results as { id: number; product_id: number | null; label: string; qty: number }[];
  if (!ol.length) throw new Invalid("Commande sans article.");

  const d = decide({
    lines: ol.map((l) => ({ order_line_id: l.id, product_id: l.product_id, label: l.label, qty: l.qty })),
    finished: new Map((finished.results as { id: number; finished_stock: number }[]).map((p) => [p.id, p.finished_stock])),
    bom: bom.results as unknown as BomLine[], materials: mats.results as unknown as MaterialStock[],
    routings, stations: stations.results as { id: number; name: string; capacity: number }[], busy: busyW, clock, nowW,
  });

  // Produits finis pris dans le stock (identique pour toutes les décisions sauf « matière manquante »).
  const stmts: D1PreparedStatement[] = [];
  if (d.status !== "En attente matière") {
    const left = new Map((finished.results as { id: number; finished_stock: number }[]).map((p) => [p.id, p.finished_stock]));
    for (const l of ol) {
      if (l.product_id == null) continue;
      const take = Math.min(l.qty, Math.max(0, Math.floor(left.get(l.product_id) ?? 0)));
      if (!take) continue;
      left.set(l.product_id, (left.get(l.product_id) ?? 0) - take);
      stmts.push(db.prepare("UPDATE order_lines SET from_stock = ? WHERE id = ?").bind(take, l.id), db.prepare("UPDATE products SET finished_stock = finished_stock - ? WHERE id = ?").bind(take, l.product_id));
    }
  }
  let start: string | null = null; let end: string | null = null;
  if (d.status === "Planifiée" || d.status === "En attente") {
    start = d.schedule.start; end = d.schedule.end;
    for (const t of d.schedule.tasks) stmts.push(db.prepare(
      `INSERT INTO tasks (order_id, order_line_id, product_id, step_position, step_name, workstation_id, lane, qty, duration_min, planned_start, planned_end, start_w, end_w)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(orderId, t.order_line_id, t.product_id, t.step_position, t.step_name, t.workstation_id, t.lane, t.qty, t.duration_min, t.planned_start, t.planned_end, t.start_w, t.end_w));
    for (const [mid, q] of d.needs) stmts.push(db.prepare("INSERT INTO reservations (order_id, material_id, qty) VALUES (?,?,?)").bind(orderId, mid, q));
  }
  stmts.push(db.prepare("UPDATE orders SET status = ?, plan_note = ?, planned_start = ?, planned_end = ?, updated_at = datetime('now') WHERE id = ?").bind(d.status, d.note, start, end, orderId));
  stmts.push(log(c, "planification", "order", orderId, { status: d.status, note: d.note }));
  await db.batch(stmts);
  return { status: d.status, note: d.note, shortages: d.status === "En attente matière" ? d.shortages : [] };
}

/** Relance, dans l'ordre d'arrivée, les commandes qui attendaient une matière. */
async function retryWaiting(c: C) {
  const { results } = await c.env.DB.prepare("SELECT id, number FROM orders WHERE status = 'En attente matière' ORDER BY date, id").all<{ id: number; number: string }>();
  const out: { number: string; status: string }[] = [];
  for (const o of results) { const r = await planOrder(c, o.id); out.push({ number: o.number, status: r.status }); }
  return out;
}

production.post("/orders/:id/confirm", async (c) => {
  guard(c, c.get("user").role === "ADMIN" || c.get("user").role === "COMMERCIAL");
  return c.json(await planOrder(c, Number(c.req.param("id"))));
});
production.post("/orders/:id/replan", async (c) => {
  guard(c, c.get("user").role === "ADMIN" || c.get("user").role === "COMMERCIAL");
  return c.json(await planOrder(c, Number(c.req.param("id"))));
});
production.post("/orders/:id/cancel", async (c) => {
  guard(c, c.get("user").role === "ADMIN" || c.get("user").role === "COMMERCIAL");
  const id = Number(c.req.param("id"));
  const o = await c.env.DB.prepare("SELECT status FROM orders WHERE id = ?").bind(id).first<{ status: string }>();
  if (!o) throw new Invalid("Commande introuvable.");
  if (o.status === "Livrée") throw new Invalid("Commande déjà livrée.");
  await c.env.DB.batch([...releaseStmts(c.env.DB, id), c.env.DB.prepare("UPDATE orders SET status='Annulée', plan_note=NULL, planned_start=NULL, planned_end=NULL WHERE id=?").bind(id), log(c, "annulation", "order", id)]);
  const replanned = await retryWaiting(c);
  return c.json({ ok: true, replanned });
});
production.post("/orders/:id/deliver", async (c) => {
  guard(c, c.get("user").role === "ADMIN" || c.get("user").role === "COMMERCIAL");
  const id = Number(c.req.param("id"));
  const r = await c.env.DB.prepare("UPDATE orders SET status='Livrée', updated_at=datetime('now') WHERE id=? AND status='Prête'").bind(id).run();
  if (!r.meta.changes) throw new Invalid("Seule une commande « Prête » peut être marquée livrée.");
  await log(c, "livraison", "order", id).run();
  return c.json({ ok: true });
});
production.post("/plan/retry", async (c) => {
  guard(c, writeProduction(c.get("user").role));
  return c.json({ replanned: await retryWaiting(c) });
});

// ---------- Tâches (atelier) ----------

production.get("/tasks", async (c) => {
  const station = c.req.query("workstation_id");
  const { results } = await c.env.DB.prepare(
    `SELECT t.*, o.number AS order_number, o.delivery_date, cl.name AS client_name, w.name AS workstation_name, l.label AS line_label
     FROM tasks t JOIN orders o ON o.id = t.order_id JOIN clients cl ON cl.id = o.client_id JOIN workstations w ON w.id = t.workstation_id
     LEFT JOIN order_lines l ON l.id = t.order_line_id
     WHERE (t.status != 'Faite' OR t.done_at >= datetime('now','-1 day')) ${station ? "AND t.workstation_id = ?" : ""}
     ORDER BY t.planned_start LIMIT 1000`).bind(...(station ? [Number(station)] : [])).all();
  return c.json(results);
});

production.post("/tasks/:id/:action{start|done|undo}", async (c) => {
  const u = c.get("user"); guard(c, runTasks(u.role));
  const id = Number(c.req.param("id")); const action = c.req.param("action");
  const t = await c.env.DB.prepare("SELECT id, order_id, status FROM tasks WHERE id = ?").bind(id).first<{ id: number; order_id: number; status: string }>();
  if (!t) throw new Invalid("Tâche introuvable.");
  const now = nowDz(); const db = c.env.DB;
  if (action === "start") {
    if (t.status !== "Planifiée") throw new Invalid("Tâche déjà commencée.");
    await db.batch([
      db.prepare("UPDATE tasks SET status='En cours', started_at=?, worker=? WHERE id=?").bind(now, u.name, id),
      db.prepare("UPDATE orders SET status='En fabrication', updated_at=datetime('now') WHERE id=? AND status IN ('Planifiée','En attente')").bind(t.order_id),
      log(c, "debut", "task", id),
    ]);
  } else if (action === "done") {
    if (t.status === "Faite") throw new Invalid("Tâche déjà faite.");
    await db.batch([
      db.prepare("UPDATE tasks SET status='Faite', started_at=COALESCE(started_at, ?), done_at=?, worker=COALESCE(worker, ?) WHERE id=?").bind(now, now, u.name, id),
      db.prepare("UPDATE orders SET status='En fabrication', updated_at=datetime('now') WHERE id=? AND status IN ('Planifiée','En attente')").bind(t.order_id),
      log(c, "fin", "task", id),
    ]);
    const left = await db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE order_id = ? AND status != 'Faite'").bind(t.order_id).first<number>("n");
    if (!left) await finishOrder(c, t.order_id);
  } else {
    if (t.status === "Planifiée") throw new Invalid("Rien à annuler.");
    await db.batch([db.prepare("UPDATE tasks SET status='Planifiée', started_at=NULL, done_at=NULL WHERE id=?").bind(id), log(c, "annule", "task", id)]);
  }
  return c.json({ ok: true });
});

/** Dernière tâche faite : matières consommées (réservations → sorties de stock), commande prête. */
async function finishOrder(c: C, orderId: number) {
  const db = c.env.DB;
  const { results } = await db.prepare("SELECT material_id, qty FROM reservations WHERE order_id = ?").bind(orderId).all<{ material_id: number; qty: number }>();
  await db.batch([
    ...results.flatMap((r) => [
      db.prepare("UPDATE materials SET stock = stock - ? WHERE id = ?").bind(r.qty, r.material_id),
      db.prepare("INSERT INTO stock_moves (material_id, delta, reason, order_id, user_id) VALUES (?,?,?,?,?)").bind(r.material_id, -r.qty, "Fabrication", orderId, c.get("user").id),
    ]),
    db.prepare("DELETE FROM reservations WHERE order_id = ?").bind(orderId),
    db.prepare("UPDATE orders SET status='Prête', plan_note='Fabrication terminée.', updated_at=datetime('now') WHERE id=?").bind(orderId),
  ]);
}

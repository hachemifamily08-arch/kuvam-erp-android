// API de l'ERP Kuvam (Cloudflare Worker). Le site React est servi par les « assets » ;
// seules les adresses /api/* passent par ici.

import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { planOrder, production, releaseStmts } from "./production";
import { hashPassword, passwordProblem, randomHex, sha256, verifyPassword } from "./auth";
import { can, Forbidden, guard, Invalid, orderNumber, orderTotal, ROLES, SHOP_STATUS, todayDz, validateClient, validateOrder, type Role } from "./domain";

import type { AppEnv, C, User } from "./env";

const app = new Hono<AppEnv>().basePath("/api");
const COOKIE = "kuvam_session";
const SESSION_DAYS = 30;

export const audit = (c: C, action: string, entity: string, id: number | null, details?: unknown) =>
  c.env.DB.prepare("INSERT INTO audit_log (user_id, action, entity, entity_id, details) VALUES (?,?,?,?,?)")
    .bind(c.get("user")?.id ?? null, action, entity, id, details === undefined ? null : JSON.stringify(details)).run();

async function startSession(c: C, userId: number) {
  const token = randomHex(32);
  await c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)")
    .bind(await sha256(token), userId, Date.now() + SESSION_DAYS * 86400_000).run();
  setCookie(c, COOKIE, token, { httpOnly: true, secure: true, sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 86400 });
}

// ---------- Connexion ----------

app.get("/setup", async (c) => {
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<number>("n");
  return c.json({ needed: !n });
});

/** Premier compte (patron). Possible uniquement tant qu'aucun compte n'existe. */
app.post("/setup", async (c) => {
  const b = await c.req.json<Record<string, string>>();
  const name = (b.name ?? "").trim(); const email = (b.email ?? "").trim().toLowerCase();
  if (name.length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Invalid("Nom et e-mail valides obligatoires.");
  const pb = passwordProblem(b.password); if (pb) throw new Invalid(pb);
  const { hash, salt } = await hashPassword(b.password);
  const res = await c.env.DB.prepare(
    "INSERT INTO users (email, name, role, pass_hash, pass_salt) SELECT ?,?,'ADMIN',?,? WHERE NOT EXISTS (SELECT 1 FROM users)",
  ).bind(email, name, hash, salt).run();
  if (!res.meta.changes) return c.json({ error: "Le compte patron existe déjà. Connectez-vous." }, 409);
  const id = Number(res.meta.last_row_id);
  await startSession(c as C, id);
  return c.json({ ok: true });
});

app.post("/login", async (c) => {
  const b = await c.req.json<Record<string, string>>();
  const email = (b.email ?? "").trim().toLowerCase();
  const since = Date.now() - 15 * 60_000;
  const fails = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM login_failures WHERE email = ? AND at > ?").bind(email, since).first<number>("n");
  if ((fails ?? 0) >= 8) return c.json({ error: "Trop d'essais. Réessayez dans 15 minutes." }, 429);
  const u = await c.env.DB.prepare("SELECT id, pass_hash, pass_salt, active FROM users WHERE email = ?").bind(email)
    .first<{ id: number; pass_hash: string; pass_salt: string; active: number }>();
  const ok = u && u.active && (await verifyPassword(String(b.password ?? ""), u.pass_hash, u.pass_salt));
  if (!ok) {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO login_failures (email, at) VALUES (?,?)").bind(email, Date.now()),
      c.env.DB.prepare("DELETE FROM login_failures WHERE at < ?").bind(Date.now() - 86400_000),
    ]);
    return c.json({ error: "E-mail ou mot de passe incorrect." }, 401);
  }
  await c.env.DB.prepare("DELETE FROM login_failures WHERE email = ?").bind(email).run();
  await startSession(c as C, u!.id);
  return c.json({ ok: true });
});

app.post("/logout", async (c) => {
  const t = getCookie(c, COOKIE);
  if (t) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(t)).run();
  deleteCookie(c, COOKIE, { path: "/" });
  return c.json({ ok: true });
});

// Tout ce qui suit demande une session valide.
app.use("*", async (c, next) => {
  const t = getCookie(c, COOKIE);
  if (!t) return c.json({ error: "Non connecté." }, 401);
  const u = await c.env.DB.prepare(
    "SELECT u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1",
  ).bind(await sha256(t), Date.now()).first<User>();
  if (!u) { deleteCookie(c, COOKIE, { path: "/" }); return c.json({ error: "Session expirée. Reconnectez-vous." }, 401); }
  c.set("user", u);
  await next();
});

app.onError((err, c) => {
  if (err instanceof Forbidden) return c.json({ error: "Votre compte n'a pas le droit de faire cela." }, 403);
  if (err instanceof Invalid) return c.json({ error: err.message }, 400);
  console.error(err);
  return c.json({ error: "Erreur du serveur. Réessayez dans un instant." }, 500);
});

app.get("/me", (c) => c.json(c.get("user")));

// ---------- Comptes (patron) ----------

app.get("/users", async (c) => {
  guard(c, can.manageUsers(c.get("user").role));
  const { results } = await c.env.DB.prepare("SELECT id, email, name, role, active, created_at FROM users ORDER BY name").all();
  return c.json(results);
});

app.post("/users", async (c) => {
  guard(c, can.manageUsers(c.get("user").role));
  const b = await c.req.json<Record<string, string>>();
  const email = (b.email ?? "").trim().toLowerCase(); const name = (b.name ?? "").trim();
  if (name.length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Invalid("Nom et e-mail valides obligatoires.");
  if (!ROLES.includes(b.role as Role)) throw new Invalid("Rôle inconnu.");
  const pb = passwordProblem(b.password); if (pb) throw new Invalid(pb);
  const exists = await c.env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first();
  if (exists) throw new Invalid("Un compte existe déjà avec cet e-mail.");
  const { hash, salt } = await hashPassword(b.password);
  const r = await c.env.DB.prepare("INSERT INTO users (email, name, role, pass_hash, pass_salt) VALUES (?,?,?,?,?)").bind(email, name, b.role, hash, salt).run();
  await audit(c as C, "creation", "user", Number(r.meta.last_row_id), { email, role: b.role });
  return c.json({ id: r.meta.last_row_id });
});

app.patch("/users/:id", async (c) => {
  const me = c.get("user"); guard(c, can.manageUsers(me.role));
  const id = Number(c.req.param("id")); const b = await c.req.json<Record<string, unknown>>();
  if (id === me.id && (b.active === false || (b.role && b.role !== "ADMIN"))) throw new Invalid("Vous ne pouvez pas retirer vos propres droits de patron.");
  const sets: string[] = []; const vals: unknown[] = [];
  if (typeof b.name === "string" && b.name.trim().length >= 2) { sets.push("name = ?"); vals.push(b.name.trim()); }
  if (b.role !== undefined) { if (!ROLES.includes(b.role as Role)) throw new Invalid("Rôle inconnu."); sets.push("role = ?"); vals.push(b.role); }
  if (b.active !== undefined) { sets.push("active = ?"); vals.push(b.active ? 1 : 0); }
  if (b.password !== undefined) {
    const pb = passwordProblem(b.password); if (pb) throw new Invalid(pb);
    const { hash, salt } = await hashPassword(String(b.password)); sets.push("pass_hash = ?", "pass_salt = ?"); vals.push(hash, salt);
  }
  if (!sets.length) return c.json({ ok: true });
  const stmts = [c.env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, id)];
  if (b.active === false || b.password !== undefined) stmts.push(c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id));
  await c.env.DB.batch(stmts);
  await audit(c as C, "modification", "user", id, { ...b, password: b.password ? "(changé)" : undefined });
  return c.json({ ok: true });
});

// ---------- Clients ----------

app.get("/clients", async (c) => {
  guard(c, can.readClients(c.get("user").role));
  const q = `%${(c.req.query("q") ?? "").trim()}%`;
  const { results } = await c.env.DB.prepare(
    `SELECT cl.*, (SELECT COUNT(*) FROM orders o WHERE o.client_id = cl.id) AS orders_count,
            (SELECT COALESCE(SUM(o.total - o.deposit),0) FROM orders o WHERE o.client_id = cl.id AND o.status NOT IN ('Livrée','Annulée')) AS open_amount
     FROM clients cl WHERE cl.name LIKE ? OR COALESCE(cl.phone,'') LIKE ? OR COALESCE(cl.city,'') LIKE ?
     ORDER BY cl.name COLLATE NOCASE LIMIT 500`,
  ).bind(q, q, q).all();
  return c.json(results);
});

app.post("/clients", async (c) => {
  guard(c, can.writeClients(c.get("user").role));
  const v = validateClient(await c.req.json());
  const r = await c.env.DB.prepare("INSERT INTO clients (name, kind, phone, email, city, address, notes) VALUES (?,?,?,?,?,?,?)")
    .bind(v.name, v.kind, v.phone, v.email, v.city, v.address, v.notes).run();
  const id = Number(r.meta.last_row_id);
  await audit(c as C, "creation", "client", id, v);
  return c.json({ id });
});

app.patch("/clients/:id", async (c) => {
  guard(c, can.writeClients(c.get("user").role));
  const id = Number(c.req.param("id")); const v = validateClient(await c.req.json());
  const r = await c.env.DB.prepare("UPDATE clients SET name=?, kind=?, phone=?, email=?, city=?, address=?, notes=?, updated_at=datetime('now') WHERE id=?")
    .bind(v.name, v.kind, v.phone, v.email, v.city, v.address, v.notes, id).run();
  if (!r.meta.changes) return c.json({ error: "Client introuvable." }, 404);
  await audit(c as C, "modification", "client", id, v);
  return c.json({ ok: true });
});

app.delete("/clients/:id", async (c) => {
  guard(c, c.get("user").role === "ADMIN");
  const id = Number(c.req.param("id"));
  const used = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE client_id = ?").bind(id).first<number>("n");
  if (used) throw new Invalid("Ce client a des commandes : il ne peut pas être supprimé.");
  await c.env.DB.prepare("DELETE FROM clients WHERE id = ?").bind(id).run();
  await audit(c as C, "suppression", "client", id);
  return c.json({ ok: true });
});

// ---------- Commandes ----------

const hideMoney = (role: Role, o: Record<string, unknown>) =>
  can.seeMoney(role) ? o : { ...o, total: null, deposit: null };

app.get("/orders", async (c) => {
  const role = c.get("user").role;
  const status = c.req.query("status"); const clientId = c.req.query("client_id");
  const where: string[] = []; const vals: unknown[] = [];
  if (status === "en_cours") where.push("o.status NOT IN ('Livrée','Annulée')");
  else if (status) { where.push("o.status = ?"); vals.push(status); }
  if (clientId) { where.push("o.client_id = ?"); vals.push(Number(clientId)); }
  const { results } = await c.env.DB.prepare(
    `SELECT o.*, cl.name AS client_name, cl.phone AS client_phone,
            (SELECT COUNT(*) FROM order_lines l WHERE l.order_id = o.id) AS lines_count
     FROM orders o JOIN clients cl ON cl.id = o.client_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY CASE WHEN o.status IN ('Livrée','Annulée') THEN 1 ELSE 0 END, COALESCE(o.delivery_date, '9999') , o.id DESC LIMIT 500`,
  ).bind(...vals).all();
  return c.json(results.map((o) => hideMoney(role, o)));
});

app.get("/orders/:id", async (c) => {
  const role = c.get("user").role; const id = Number(c.req.param("id"));
  const o = await c.env.DB.prepare("SELECT o.*, cl.name AS client_name, cl.phone AS client_phone, cl.city AS client_city FROM orders o JOIN clients cl ON cl.id = o.client_id WHERE o.id = ?").bind(id).first();
  if (!o) return c.json({ error: "Commande introuvable." }, 404);
  const { results } = await c.env.DB.prepare("SELECT * FROM order_lines WHERE order_id = ? ORDER BY position").bind(id).all();
  const lines = can.seeMoney(role) ? results : results.map((l) => ({ ...l, unit_price: null }));
  return c.json({ ...hideMoney(role, o), lines });
});

const lineStmts = (db: D1Database, orderId: number, lines: ReturnType<typeof validateOrder>["lines"]) =>
  lines.map((l, i) => db.prepare("INSERT INTO order_lines (order_id, position, variante_id, product_id, label, qty, unit_price) VALUES (?,?,?,?,?,?,?)")
    .bind(orderId, i + 1, l.variante_id, l.product_id, l.label, l.qty, l.unit_price));

app.post("/orders", async (c) => {
  const u = c.get("user"); guard(c, can.writeOrders(u.role));
  const today = todayDz();
  const v = validateOrder(await c.req.json(), today);
  const client = await c.env.DB.prepare("SELECT 1 FROM clients WHERE id = ?").bind(v.client_id).first();
  if (!client) throw new Invalid("Client introuvable.");
  const year = v.date.slice(0, 4); const counter = `orders-${year}`;
  const n = await c.env.DB.prepare(
    "INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1 RETURNING value",
  ).bind(counter).first<number>("value");
  const number = orderNumber(year, n!);
  const r = await c.env.DB.prepare(
    "INSERT INTO orders (number, client_id, date, delivery_date, status, channel, payment, deposit, total, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
  ).bind(number, v.client_id, v.date, v.delivery_date, v.status, v.channel, v.payment, v.deposit, orderTotal(v.lines), v.notes, u.id).run();
  const id = Number(r.meta.last_row_id);
  await c.env.DB.batch(lineStmts(c.env.DB, id, v.lines));
  await audit(c as C, "creation", "order", id, { number, total: orderTotal(v.lines) });
  if (v.status !== "Confirmée") return c.json({ id, number });
  try { return c.json({ id, number, plan: await planOrder(c as C, id) }); }
  catch (e) {
    const note = e instanceof Invalid || e instanceof Error ? e.message : "Planification impossible.";
    await c.env.DB.prepare("UPDATE orders SET plan_note = ? WHERE id = ?").bind(note, id).run();
    return c.json({ id, number, plan: { status: "Confirmée", note } });
  }
});

app.put("/orders/:id", async (c) => {
  const u = c.get("user"); guard(c, can.writeOrders(u.role));
  const id = Number(c.req.param("id"));
  const v = validateOrder(await c.req.json(), todayDz());
  const old = await c.env.DB.prepare("SELECT status FROM orders WHERE id = ?").bind(id).first<{ status: string }>();
  if (!old) return c.json({ error: "Commande introuvable." }, 404);
  if (["En fabrication", "Prête", "Livrée"].includes(old.status)) throw new Invalid(`Commande « ${old.status} » : elle ne peut plus être modifiée.`);
  // Toute modification annule la planification : la commande est à reconfirmer.
  await c.env.DB.batch([
    ...releaseStmts(c.env.DB, id),
    c.env.DB.prepare("UPDATE orders SET client_id=?, date=?, delivery_date=?, status=?, channel=?, payment=?, deposit=?, total=?, notes=?, plan_note=?, planned_start=NULL, planned_end=NULL, updated_at=datetime('now') WHERE id=?")
      .bind(v.client_id, v.date, v.delivery_date, old.status === "Nouvelle" ? "Nouvelle" : "Nouvelle", v.channel, v.payment, v.deposit, orderTotal(v.lines), v.notes,
        old.status === "Nouvelle" ? null : "Commande modifiée : à reconfirmer.", id),
    c.env.DB.prepare("DELETE FROM order_lines WHERE order_id = ?").bind(id),
    ...lineStmts(c.env.DB, id, v.lines),
  ]);
  await audit(c as C, "modification", "order", id, { total: orderTotal(v.lines) });
  return c.json({ ok: true });
});

app.delete("/orders/:id", async (c) => {
  guard(c, c.get("user").role === "ADMIN");
  const id = Number(c.req.param("id"));
  await c.env.DB.batch([...releaseStmts(c.env.DB, id), c.env.DB.prepare("DELETE FROM orders WHERE id = ?").bind(id)]);
  await audit(c as C, "suppression", "order", id);
  return c.json({ ok: true });
});

// ---------- Boutique en ligne (lecture seule) ----------

const shop = (c: C) => { if (!c.env.SHOP) throw new Invalid("La base de la boutique n'est pas reliée à l'ERP."); return c.env.SHOP; };

/** Catalogue de la boutique : une ligne par variante active, pour remplir les commandes. */
app.get("/shop/catalogue", async (c) => {
  const role = c.get("user").role;
  const { results } = await shop(c as C).prepare(
    `SELECT v.id AS variante_id, p.id AS produit_id, p.nom_fr AS produit, v.libelle_fr AS variante, v.sku, v.prix, v.stock, v.sur_commande
     FROM variantes v JOIN produits p ON p.id = v.produit_id WHERE v.actif = 1 ORDER BY p.position, p.nom_fr, v.position LIMIT 2000`,
  ).all();
  return c.json(can.seeMoney(role) ? results : results.map((r) => ({ ...r, prix: null })));
});

/** Commandes passées sur kuvam-decoration.com. */
app.get("/shop/orders", async (c) => {
  const role = c.get("user").role;
  const statut = c.req.query("statut");
  const st = statut && statut in SHOP_STATUS ? statut : null;
  const { results } = await shop(c as C).prepare(
    `SELECT id, reference, statut, client_nom, client_tel, wilaya_nom, commune_nom, type_livraison, total, tracking, tracking_statut, source, cree_le,
            (SELECT GROUP_CONCAT(produit_nom || COALESCE(' — ' || variante_nom, '') || ' × ' || quantite, ' ; ') FROM commande_lignes l WHERE l.commande_id = commandes.id) AS articles
     FROM commandes ${st ? "WHERE statut = ?" : ""} ORDER BY cree_le DESC LIMIT 300`,
  ).bind(...(st ? [st] : [])).all();
  return c.json(results.map((r) => ({ ...r, statut_fr: SHOP_STATUS[String(r.statut)] ?? r.statut, total: can.seeMoney(role) ? r.total : null })));
});

/** Tableau de bord : chiffres du jour et commandes à suivre. */
app.get("/dashboard", async (c) => {
  const role = c.get("user").role; const today = todayDz(); const month = today.slice(0, 7);
  const db = c.env.DB;
  const [open, late, monthSales] = await db.batch([
    db.prepare("SELECT status, COUNT(*) AS n FROM orders WHERE status NOT IN ('Livrée','Annulée') GROUP BY status"),
    db.prepare("SELECT COUNT(*) AS n FROM orders WHERE status NOT IN ('Livrée','Annulée') AND delivery_date < ?").bind(today),
    db.prepare("SELECT COALESCE(SUM(total),0) AS s, COUNT(*) AS n FROM orders WHERE status != 'Annulée' AND substr(date,1,7) = ?").bind(month),
  ]);
  let shopStats: unknown = null;
  if (c.env.SHOP) {
    try {
      const r = await c.env.SHOP.prepare(
        `SELECT SUM(statut = 'nouvelle') AS nouvelles, SUM(statut = 'confirmee') AS confirmees, SUM(statut = 'expediee') AS expediees,
                SUM(CASE WHEN statut NOT IN ('annulee','retournee','echouee') AND substr(cree_le,1,7) = ? THEN total ELSE 0 END) AS ca_mois,
                SUM(CASE WHEN substr(cree_le,1,7) = ? THEN 1 ELSE 0 END) AS commandes_mois
         FROM commandes`,
      ).bind(month, month).first<Record<string, number>>();
      shopStats = r && (can.seeMoney(role) ? r : { ...r, ca_mois: null });
    } catch (e) { console.error("boutique", e); }
  }
  const ms = monthSales.results[0] as { s: number; n: number };
  return c.json({
    open: open.results, late: (late.results[0] as { n: number }).n,
    month: { orders: ms.n, total: can.seeMoney(role) ? ms.s : null },
    shop: shopStats,
  });
});

app.route("/", production);

app.all("*", (c) => c.json({ error: "Adresse inconnue." }, 404));

export default app;

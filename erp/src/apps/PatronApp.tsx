// Kuvam Patron : l'entreprise en un coup d'œil sur le téléphone du patron.
// Lecture seule — pour saisir ou modifier, un lien ouvre l'ERP complet.

import { useMemo, useState } from "react";
import { AlertTriangle, Banknote, Check, ExternalLink, Factory, Home, PackageX, Phone, ShoppingCart, Tags, Truck, Wallet } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { AlertCenter } from "./AlertCenter";
import { progressEvents } from "../domain/alerts";
import { canSeeCosts } from "../auth/roles";
import { useCollection } from "../data/store";
import type { Attendance, Carrier, Client, Expense, Invoice, Material, Order, Payment, Product, Purchase, Sale, Shipment, Task, Worker } from "../data/types";
import { stockLevel } from "../domain/business";
import { dayPlan, isLate, planProgress } from "../domain/planning";
import { addDays, displayInvoiceStatus, remaining } from "../domain/sales";
import { formatDateFr, formatDzd, localDate } from "../domain/dates";
import { BigStat, Empty, ListCard, MobileShell, Section, type MobileTab } from "./MobileShell";
import { Badge, Button, Spinner } from "../components/ui";
import { PriceLibrary } from "./PriceLibrary";

type TabKey = "accueil" | "commandes" | "atelier" | "argent" | "stock" | "prix";
const PATRON_ROLES = ["ADMIN", "COMPTABILITE"];
const OPEN_ORDER = (o: Order) => !["Livrée", "Annulée"].includes(o.status ?? "");
const short = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} M DA` : formatDzd(n));

function ErpLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <a href={to} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
      {children}<ExternalLink className="h-3.5 w-3.5" aria-hidden />
    </a>
  );
}

export function PatronApp() {
  const { role, member } = useAuth();
  const allowed = !!role && PATRON_ROLES.includes(role);
  const finance = canSeeCosts(role);
  const [tab, setTabState] = useState<TabKey>(() => (sessionStorage.getItem("kuvam.patron.tab") as TabKey) || "accueil");
  const setTab = (t: TabKey) => { setTabState(t); try { sessionStorage.setItem("kuvam.patron.tab", t); } catch { /* */ } window.scrollTo(0, 0); };

  const on = (c: string) => (allowed ? c : null);
  const invoices = useCollection<Invoice>(on("invoices"));
  const sales = useCollection<Sale>(on("sales"));
  const payments = useCollection<Payment>(on("payments"));
  const shipments = useCollection<Shipment>(on("shipments"));
  const carriers = useCollection<Carrier>(on("carriers"));
  const orders = useCollection<Order>(on("orders"));
  const clients = useCollection<Client>(on("clients"));
  const products = useCollection<Product>(on("products"));
  const materials = useCollection<Material>(on("materials"));
  const tasks = useCollection<Task>(on("tasks"));
  const workers = useCollection<Worker>(on("workers"));
  const attendance = useCollection<Attendance>(on("attendance"));
  const expenses = useCollection<Expense>(allowed && finance ? "expenses" : null);
  const purchases = useCollection<Purchase>(on("purchase_orders"));

  const today = localDate();
  const month = today.slice(0, 7);

  const d = useMemo(() => {
    const clientName = new Map(clients.items.map((c) => [c.id, c]));
    const validInv = invoices.items.filter((f) => f.status !== "Brouillon" && f.status !== "Annulée");
    const validSales = sales.items.filter((s) => !s.cancelled);
    const revenueOf = (prefix: string) =>
      validInv.filter((f) => (f.date ?? "").startsWith(prefix)).reduce((t, f) => t + Number(f.total_ttc ?? 0), 0) +
      validSales.filter((s) => (s.date ?? "").startsWith(prefix)).reduce((t, s) => t + Number(s.total ?? 0), 0);

    const tasksByOrder = new Map<string, Task[]>();
    for (const t of tasks.items) {
      const k = String(t.order_id ?? "");
      tasksByOrder.set(k, [...(tasksByOrder.get(k) ?? []), t]);
    }
    const openOrders = orders.items.filter(OPEN_ORDER).map((o) => {
      const ts = tasksByOrder.get(o.id) ?? [];
      return {
        o,
        client: o.client_id ? clientName.get(String(o.client_id))?.name : undefined,
        done: ts.filter((t) => t.status === "Fait").length,
        total: ts.length,
        late: !!o.delivery_date && o.delivery_date < today,
      };
    }).sort((a, b) => (a.o.delivery_date || "9999").localeCompare(b.o.delivery_date || "9999"));

    const unpaid = validInv.filter((f) => remaining(f) > 0.5).map((f) => ({
      f,
      client: f.client_id ? clientName.get(String(f.client_id)) : undefined,
      late: displayInvoiceStatus(f, today) === "En retard",
      rest: remaining(f),
    })).sort((a, b) => Number(b.late) - Number(a.late) || (a.f.due_date ?? "").localeCompare(b.f.due_date ?? ""));

    const codByCarrier = new Map<string, { name: string; amount: number; count: number }>();
    for (const s of shipments.items.filter((x) => x.status === "Livrée" && !x.remitted_at)) {
      const k = String(s.carrier_id ?? "");
      const cur = codByCarrier.get(k) ?? { name: carriers.items.find((c) => c.id === k)?.name ?? "Sans transporteur", amount: 0, count: 0 };
      cur.amount += Number(s.collected ?? 0) - Number(s.delivery_fee ?? 0);
      cur.count += 1;
      codByCarrier.set(k, cur);
    }

    const shiftsToday = attendance.items.filter((a) => a.date === today);
    const presentIds = new Set(shiftsToday.filter((a) => !a.check_out).map((a) => String(a.worker_id)));
    const cameIds = new Set(shiftsToday.map((a) => String(a.worker_id)));
    const activeWorkers = workers.items.filter((w) => w.active === undefined || Boolean(Number(w.active)));
    const crew = activeWorkers.map((w) => ({
      w,
      present: presentIds.has(w.id),
      came: cameIds.has(w.id),
      since: shiftsToday.filter((a) => String(a.worker_id) === w.id).map((a) => a.check_in).sort()[0],
      plan: dayPlan(tasks.items, w.id, today),
    })).map((c) => ({ ...c, progress: planProgress(c.plan) })).sort((a, b) => Number(b.present) - Number(a.present) || Number(b.came) - Number(a.came) || a.w.name.localeCompare(b.w.name, "fr"));

    const low = [...products.items.map((p) => ({ ...p, kind: "Produit" })), ...materials.items.map((x) => ({ ...x, kind: "Matière" }))]
      .filter((a) => a.active !== false && stockLevel(a.stock, a.min_stock) !== "ok")
      .map((a) => ({ ...a, level: stockLevel(a.stock, a.min_stock) }))
      .sort((a, b) => Number(a.stock ?? 0) - Number(b.stock ?? 0));

    return {
      revenueToday: revenueOf(today),
      revenueMonth: revenueOf(month),
      cashedToday: payments.items.filter((p) => p.date === today).reduce((t, p) => t + Number(p.amount), 0),
      cashedMonth: payments.items.filter((p) => (p.date ?? "").startsWith(month)).reduce((t, p) => t + Number(p.amount), 0),
      unpaid,
      unpaidTotal: unpaid.reduce((t, u) => t + u.rest, 0),
      lateTotal: unpaid.filter((u) => u.late).reduce((t, u) => t + u.rest, 0),
      cod: [...codByCarrier.values()].sort((a, b) => b.amount - a.amount),
      codTotal: [...codByCarrier.values()].reduce((t, c) => t + c.amount, 0),
      inTransit: shipments.items.filter((s) => ["À expédier", "Expédiée"].includes(s.status ?? "")),
      openOrders,
      dueSoon: openOrders.filter((x) => x.o.delivery_date && x.o.delivery_date <= addDays(today, 7)),
      lateOrders: openOrders.filter((x) => x.late).length,
      crew,
      present: crew.filter((c) => c.present).length,
      tasksRunning: tasks.items.filter((t) => t.status === "En cours").length,
      tasksFree: tasks.items.filter((t) => !t.worker_id && t.status !== "Fait").length,
      tasksDoneToday: tasks.items.filter((t) => t.status === "Fait" && (t.done ?? "").startsWith(today)).length,
      low,
      recentPayments: [...payments.items].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.id.localeCompare(a.id)).slice(0, 8),
      spendMonth: expenses.items.filter((e) => (e.date ?? "").startsWith(month)).reduce((t, e) => t + Number(e.amount), 0)
        + purchases.items.filter((p) => (p.date ?? "").startsWith(month)).reduce((t, p) => t + Number(p.total ?? 0), 0),
    };
  }, [invoices.items, sales.items, payments.items, shipments.items, carriers.items, orders.items, clients.items, products.items, materials.items, tasks.items, workers.items, attendance.items, expenses.items, purchases.items, today, month]);

  const alertEvents = useMemo(() => progressEvents(tasks.items, workers.items), [tasks.items, workers.items]);
  const loading = invoices.loading || orders.loading || tasks.loading;

  if (!allowed) {
    return (
      <MobileShell title="Kuvam Patron" icon="/icon-patron.svg" accent="bg-stone-900">
        <Empty>Cette application est réservée au patron et à la comptabilité.<br /><a className="mt-3 inline-block font-semibold text-amber-700" href="/">Ouvrir l'ERP</a></Empty>
      </MobileShell>
    );
  }

  const tabs: MobileTab<TabKey>[] = [
    { key: "accueil", label: "Accueil", icon: Home },
    { key: "commandes", label: "Commandes", icon: ShoppingCart, badge: d.lateOrders },
    { key: "atelier", label: "Atelier", icon: Factory },
    { key: "argent", label: "Argent", icon: Wallet, badge: d.unpaid.filter((u) => u.late).length },
    { key: "stock", label: "Stock", icon: PackageX, badge: d.low.length },
    ...(finance ? [{ key: "prix" as const, label: "Prix", icon: Tags }] : []),
  ];

  return (
    <MobileShell title="Kuvam Patron" icon="/icon-patron.svg" accent="bg-stone-900" tabs={tabs} tab={tab} onTab={setTab}
      headerExtra={<a href="/" target="_blank" rel="noreferrer" className="rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-white/40">ERP</a>}>
      <AlertCenter uid={member?.uid ?? ""} events={alertEvents} ready={!tasks.loading && !workers.loading} icon="/icon-patron-192.png" />
      {loading && <div className="flex justify-center py-6"><Spinner /></div>}

      {tab === "accueil" && (
        <>
          <p className="mb-3 text-sm text-stone-500">{formatDateFr(today)}</p>
          <div className="mb-5 grid grid-cols-2 gap-3">
            <BigStat label="Ventes aujourd'hui" value={short(d.revenueToday)} sub={`Encaissé : ${short(d.cashedToday)}`} />
            <BigStat label="Ventes ce mois" value={short(d.revenueMonth)} sub={`Encaissé : ${short(d.cashedMonth)}`} tone="success" />
            <BigStat label="Reste à encaisser" value={short(d.unpaidTotal)} sub={d.lateTotal ? `dont en retard : ${short(d.lateTotal)}` : "Rien en retard"} tone={d.lateTotal ? "danger" : undefined} onClick={() => setTab("argent")} />
            <BigStat label="COD à reverser" value={short(d.codTotal)} sub={`${d.inTransit.length} colis en route`} tone={d.codTotal ? "warning" : undefined} onClick={() => setTab("argent")} />
            <BigStat label="Présents à l'atelier" value={`${d.present} / ${d.crew.length}`} sub={`Planning : ${d.crew.reduce((t, c) => t + c.progress.done, 0)} / ${d.crew.reduce((t, c) => t + c.progress.total, 0)} faites`} onClick={() => setTab("atelier")} />
            <BigStat label="Commandes en cours" value={d.openOrders.length} sub={d.lateOrders ? `${d.lateOrders} en retard` : "Aucune en retard"} tone={d.lateOrders ? "danger" : undefined} onClick={() => setTab("commandes")} />
            {finance && <BigStat label="Dépenses + achats du mois" value={short(d.spendMonth)} />}
            <BigStat label="Stock bas" value={d.low.length} sub="articles sous le minimum" tone={d.low.length ? "warning" : undefined} onClick={() => setTab("stock")} />
          </div>

          <Section title="À livrer dans les 7 jours">
            {d.dueSoon.length === 0 ? <Empty>Rien à livrer cette semaine.</Empty> : (
              <ListCard>{d.dueSoon.slice(0, 6).map((x) => <OrderRow key={x.o.id} x={x} />)}</ListCard>
            )}
          </Section>

          <Section title="Derniers encaissements">
            {d.recentPayments.length === 0 ? <Empty>Aucun encaissement.</Empty> : (
              <ListCard>{d.recentPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0"><div className="truncate font-medium">{p.method ?? "Paiement"}{p.number ? ` · ${p.number}` : ""}</div><div className="text-xs text-stone-500">{formatDateFr(p.date ?? "")}</div></div>
                  <div className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatDzd(Number(p.amount))}</div>
                </li>
              ))}</ListCard>
            )}
          </Section>
        </>
      )}

      {tab === "commandes" && (
        <Section title={`Commandes en cours (${d.openOrders.length})`} action={<ErpLink to="/commandes">Tout voir</ErpLink>}>
          {d.openOrders.length === 0 ? <Empty>Aucune commande en cours.</Empty> : <ListCard>{d.openOrders.map((x) => <OrderRow key={x.o.id} x={x} />)}</ListCard>}
        </Section>
      )}

      {tab === "atelier" && (
        <>
          <div className="mb-5 grid grid-cols-3 gap-3">
            <BigStat label="Planning du jour" value={`${d.crew.reduce((t, c) => t + c.progress.done, 0)} / ${d.crew.reduce((t, c) => t + c.progress.total, 0)}`} tone="success" />
            <BigStat label="Présents" value={`${d.present} / ${d.crew.length}`} />
            <BigStat label="Sans ouvrier" value={d.tasksFree} tone={d.tasksFree ? "warning" : undefined} />
          </div>
          <Section title="Ouvriers aujourd'hui" action={<ErpLink to="/fabrication">Fabrication</ErpLink>}>
            {d.crew.length === 0 ? <Empty>Aucun ouvrier enregistré.</Empty> : (
              <ListCard>{d.crew.map((c) => (
                <li key={c.w.id} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${c.present ? "bg-emerald-500" : c.came ? "bg-stone-400" : "bg-red-400"}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{c.w.name}</div>
                      <div className="text-xs text-stone-500">
                        {c.present ? `Présent depuis ${c.since?.slice(0, 5)}` : c.came ? "Parti" : "Pas pointé"}{c.w.poste ? ` · ${c.w.poste}` : ""}
                      </div>
                    </div>
                    {c.w.phone && <a href={`tel:${c.w.phone}`} className="rounded-full p-2 text-stone-500" aria-label={`Appeler ${c.w.name}`}><Phone className="h-4 w-4" /></a>}
                  </div>
                  {c.plan.length > 0 && (
                    <div className="ml-5 mt-2">
                      <div className="mb-1.5 flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${c.progress.pct}%` }} /></div>
                        <span className="text-xs font-semibold tabular-nums">{c.progress.done}/{c.progress.total}</span>
                      </div>
                      <ul className="space-y-1">
                        {c.plan.map((t) => (
                          <li key={t.id} className="flex items-start gap-2 text-xs">
                            <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${t.status === "Fait" ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-400"}`}>{t.status === "Fait" && <Check className="h-3 w-3" aria-hidden />}</span>
                            <span className={t.status === "Fait" ? "text-stone-400 line-through" : ""}>
                              {t.step_name} — {t.product_name}{t.qty ? ` × ${t.qty}` : ""}
                              {isLate(t, today) && <span className="ml-1 font-semibold text-red-600">(en retard)</span>}
                              {t.status === "Fait" && t.done && <span className="ml-1 text-emerald-700 no-underline">{t.done.slice(11, 16)}</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {c.plan.length === 0 && <div className="ml-5 mt-1 text-xs text-stone-400">Rien de prévu aujourd'hui</div>}
                </li>
              ))}</ListCard>
            )}
          </Section>
        </>
      )}

      {tab === "argent" && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3">
            <BigStat label="Reste à encaisser" value={short(d.unpaidTotal)} />
            <BigStat label="Dont en retard" value={short(d.lateTotal)} tone={d.lateTotal ? "danger" : undefined} />
          </div>
          <Section title="Factures non payées" action={<ErpLink to="/factures">Factures</ErpLink>}>
            {d.unpaid.length === 0 ? <Empty>Toutes les factures sont payées.</Empty> : (
              <ListCard>{d.unpaid.map((u) => (
                <li key={u.f.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="truncate font-medium">{u.client?.name ?? "Client"}</span>{u.late && <Badge tone="danger">En retard</Badge>}</div>
                    <div className="text-xs text-stone-500">{u.f.number}{u.f.due_date ? ` · échéance ${formatDateFr(u.f.due_date)}` : ""}</div>
                  </div>
                  <div className={`text-right text-sm font-semibold tabular-nums ${u.late ? "text-red-600" : ""}`}>{formatDzd(u.rest)}</div>
                  {u.client?.phone && <a href={`tel:${u.client.phone}`} className="rounded-full bg-stone-100 p-2 dark:bg-stone-800" aria-label={`Appeler ${u.client.name}`}><Phone className="h-4 w-4" /></a>}
                </li>
              ))}</ListCard>
            )}
          </Section>
          <Section title="Livraisons COD encaissées, pas encore reversées" action={<ErpLink to="/paiements">Paiements</ErpLink>}>
            {d.cod.length === 0 ? <Empty>Les transporteurs ne vous doivent rien.</Empty> : (
              <ListCard>{d.cod.map((c) => (
                <li key={c.name} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-2"><Truck className="h-4 w-4 text-stone-400" aria-hidden /><span className="font-medium">{c.name}</span><span className="text-xs text-stone-500">{c.count} colis</span></div>
                  <div className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">{formatDzd(c.amount)}</div>
                </li>
              ))}</ListCard>
            )}
          </Section>
          <p className="flex items-center gap-2 text-xs text-stone-500"><Banknote className="h-4 w-4" aria-hidden />{d.inTransit.length} colis en route (à expédier ou expédiés).</p>
        </>
      )}

      {tab === "prix" && finance && <PriceLibrary materials={materials.items} />}

      {tab === "stock" && (
        <Section title={`Stock bas (${d.low.length})`} action={<ErpLink to="/articles">Articles</ErpLink>}>
          {d.low.length === 0 ? <Empty>Tout le stock est au-dessus du minimum.</Empty> : (
            <ListCard>{d.low.map((a) => (
              <li key={`${a.kind}-${a.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0"><div className="truncate font-medium">{a.name}</div><div className="text-xs text-stone-500">{a.kind} · minimum {Number(a.min_stock ?? 0)}</div></div>
                <div className="flex items-center gap-2">
                  {a.level === "rupture" && <AlertTriangle className="h-4 w-4 text-red-600" aria-hidden />}
                  <span className={`font-semibold tabular-nums ${a.level === "rupture" ? "text-red-600" : "text-amber-700 dark:text-amber-400"}`}>{Number(a.stock ?? 0)}{"unit" in a && a.unit ? ` ${a.unit}` : ""}</span>
                </div>
              </li>
            ))}</ListCard>
          )}
          <Button variant="secondary" className="mt-4 w-full py-3" onClick={() => window.open("/achats", "_blank")}>Faire un achat dans l'ERP</Button>
        </Section>
      )}
    </MobileShell>
  );
}

function OrderRow({ x }: { x: { o: Order; client?: string; done: number; total: number; late: boolean } }) {
  const pct = x.total ? Math.round((x.done / x.total) * 100) : 0;
  return (
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-medium">{x.client ?? (x.o.channel === "En ligne" ? "Client en ligne" : "Client")}</div>
          <div className="text-xs text-stone-500">{x.o.number} · {x.o.status}</div>
        </div>
        <div className="text-right">
          <div className="text-sm font-semibold tabular-nums">{formatDzd(Number(x.o.total ?? 0))}</div>
          {x.o.delivery_date && <div className={`text-xs ${x.late ? "font-semibold text-red-600" : "text-stone-500"}`}>{x.late ? "En retard · " : ""}{formatDateFr(x.o.delivery_date)}</div>}
        </div>
      </div>
      {x.total > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
          <span className="text-xs tabular-nums text-stone-500">{x.done}/{x.total}</span>
        </div>
      )}
    </li>
  );
}

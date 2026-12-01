import { useMemo } from "react";
import { Link } from "react-router";
import { AlertTriangle, Banknote, Factory, PackageX, ShoppingCart, TrendingUp, Truck, Wallet } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { canAccess, canSeeCosts, type Role } from "../auth/roles";
import { useCollection } from "../data/store";
import { useBascule } from "../data/sensitive";
import type { Expense, Invoice, Material, Order, Payment, Product, Purchase, Sale, Shipment, Task } from "../data/types";
import { Alert, Badge, Card, PageHeader } from "../components/ui";
import { NAV_ITEMS } from "../layout/navigation";
import { stockLevel } from "../domain/business";
import { addDays, remaining } from "../domain/sales";
import { formatDateFr, formatDzd, localDate } from "../domain/dates";

const has = (role: Role | null, list: Role[]) => !!role && list.includes(role);
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function Kpi({ label, value, icon: Icon, to, tone }: { label: string; value: React.ReactNode; icon: typeof TrendingUp; to?: string; tone?: "danger" | "success" }) {
  const body = (
    <Card className="h-full p-4 transition hover:border-amber-400">
      <div className="flex items-center justify-between text-sm text-stone-500">{label}<Icon className="h-4 w-4" aria-hidden /></div>
      <div className={`mt-2 text-2xl font-semibold tabular-nums ${tone === "danger" ? "text-red-600" : tone === "success" ? "text-emerald-700 dark:text-emerald-400" : ""}`}>{value}</div>
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

export function DashboardPage() {
  const { member, role } = useAuth();
  const bascule = useBascule();
  const today = localDate();
  const month = today.slice(0, 7);
  const salesRead = has(role, ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"]);
  const orderRead = canAccess(role, "commandes");
  const purchaseRead = has(role, ["ADMIN", "LOGISTIQUE", "COMPTABILITE"]);
  const finance = canSeeCosts(role);

  const invoices = useCollection<Invoice>(salesRead ? "invoices" : null);
  const sales = useCollection<Sale>(orderRead ? "sales" : null);
  const payments = useCollection<Payment>(orderRead ? "payments" : null);
  const shipments = useCollection<Shipment>(orderRead ? "shipments" : null);
  const orders = useCollection<Order>(orderRead ? "orders" : null);
  const products = useCollection<Product>("products");
  const materials = useCollection<Material>("materials");
  const tasks = useCollection<Task>("tasks");
  const expenses = useCollection<Expense>(finance ? "expenses" : null);
  const purchases = useCollection<Purchase>(purchaseRead ? "purchase_orders" : null);

  const k = useMemo(() => {
    const validInv = invoices.items.filter((f) => f.status !== "Brouillon" && f.status !== "Annulée");
    const validSales = sales.items.filter((s) => !s.cancelled);
    const revenueOf = (prefix: string) =>
      validInv.filter((f) => (f.date ?? "").startsWith(prefix)).reduce((t, f) => t + Number(f.total_ttc ?? 0), 0) +
      validSales.filter((s) => (s.date ?? "").startsWith(prefix)).reduce((t, s) => t + Number(s.total ?? 0), 0);
    const [y, m] = month.split("-").map(Number);
    const series = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(Date.UTC(y, m - 1 - (5 - i), 1));
      const key = d.toISOString().slice(0, 7);
      return { key, label: MONTHS[d.getUTCMonth()], value: revenueOf(key) };
    });
    const low = [...products.items.map((p) => ({ ...p, kind: "Produit" })), ...materials.items.map((x) => ({ ...x, kind: "Matière" }))]
      .filter((a) => a.active !== false && stockLevel(a.stock, a.min_stock) !== "ok");
    const soon = orders.items
      .filter((o) => !["Livrée", "Annulée"].includes(o.status ?? "") && o.delivery_date && o.delivery_date <= addDays(today, 7))
      .sort((a, b) => (a.delivery_date ?? "").localeCompare(b.delivery_date ?? ""));
    return {
      revenue: revenueOf(month),
      cashed: payments.items.filter((p) => (p.date ?? "").startsWith(month)).reduce((t, p) => t + Number(p.amount), 0),
      unpaid: validInv.reduce((t, f) => t + remaining(f), 0),
      cod: shipments.items.filter((s) => s.status === "Livrée" && !s.remitted_at).reduce((t, s) => t + Number(s.collected ?? 0) - Number(s.delivery_fee ?? 0), 0),
      codTransit: shipments.items.filter((s) => ["À expédier", "Expédiée"].includes(s.status ?? "")).length,
      low,
      tasksOpen: tasks.items.filter((t) => t.status === "En cours").length,
      tasksTodo: tasks.items.filter((t) => t.status !== "Fait").length,
      spend: expenses.items.filter((e) => e.date.startsWith(month)).reduce((t, e) => t + Number(e.amount), 0)
        + purchases.items.filter((p) => (p.date ?? "").startsWith(month)).reduce((t, p) => t + Number(p.total ?? 0), 0),
      series,
      soon,
    };
  }, [invoices.items, sales.items, payments.items, shipments.items, orders.items, products.items, materials.items, tasks.items, expenses.items, purchases.items, month, today]);

  const max = Math.max(1, ...k.series.map((s) => s.value));
  const modules = NAV_ITEMS.filter((i) => i.key !== "dashboard" && canAccess(role, i.key));

  return (
    <>
      <PageHeader title={`Bonjour ${member?.name ?? ""}`} description="Vue d'ensemble de l'activité" />

      {role === "ADMIN" && !bascule.loading && !bascule.legacyStopped && (
        <div className="mb-6">
          <Alert>
            <div className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span><b>Transition en cours.</b> L'ancien ERP Windows fonctionne encore. Suivez la bascule dans <Link to="/parametres" className="underline">Paramètres</Link>.</span>
            </div>
          </Alert>
        </div>
      )}

      <section aria-label="Indicateurs" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {salesRead && <Kpi label="Chiffre d'affaires du mois" value={formatDzd(k.revenue)} icon={TrendingUp} to="/factures" />}
        {orderRead && <Kpi label="Encaissé ce mois" value={formatDzd(k.cashed)} icon={Wallet} to="/paiements" tone="success" />}
        {salesRead && <Kpi label="Factures impayées" value={formatDzd(k.unpaid)} icon={Banknote} to="/factures" tone={k.unpaid > 0 ? "danger" : undefined} />}
        {orderRead && <Kpi label={`COD à reverser (${k.codTransit} colis en route)`} value={formatDzd(k.cod)} icon={Truck} to="/paiements" tone={k.cod > 0 ? "danger" : undefined} />}
        <Kpi label="Articles sous le seuil" value={k.low.length} icon={PackageX} to="/articles" tone={k.low.length ? "danger" : undefined} />
        <Kpi label="Tâches d'atelier (en cours / à faire)" value={`${k.tasksOpen} / ${k.tasksTodo}`} icon={Factory} to="/fabrication" />
        {finance && <Kpi label="Achats + dépenses du mois" value={formatDzd(k.spend)} icon={ShoppingCart} to="/achats" />}
      </section>

      <div className="mb-8 grid gap-4 lg:grid-cols-3">
        {salesRead && (
          <Card className="lg:col-span-2">
            <h2 className="mb-4 text-sm font-semibold">Chiffre d'affaires (factures + ventes détail), 6 derniers mois</h2>
            <div className="flex h-44 items-end gap-3">
              {k.series.map((s) => (
                <div key={s.key} className="flex flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[10px] tabular-nums text-stone-500">{s.value ? `${Math.round(s.value / 1000)} k` : ""}</span>
                  <div className={`w-full rounded-t ${s.key === month ? "bg-amber-500" : "bg-stone-300 dark:bg-stone-600"}`} style={{ height: `${Math.max((s.value / max) * 100, s.value ? 3 : 1)}%` }} title={formatDzd(s.value)} />
                  <span className="text-xs text-stone-500">{s.label}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
        <Card>
          <h2 className="mb-3 text-sm font-semibold">Stock bas</h2>
          {k.low.length === 0 ? <p className="text-sm text-stone-500">Rien à signaler.</p> : (
            <ul className="space-y-1.5 text-sm">
              {k.low.slice(0, 8).map((a) => (
                <li key={`${a.kind}${a.id}`} className="flex justify-between gap-2"><span className="truncate">{a.name}</span><Badge tone={Number(a.stock ?? 0) <= 0 ? "danger" : "warning"}>{a.stock ?? 0}</Badge></li>
              ))}
            </ul>
          )}
        </Card>
        {orderRead && (
          <Card className={salesRead ? "lg:col-span-3" : "lg:col-span-2"}>
            <h2 className="mb-3 text-sm font-semibold">Commandes à livrer dans les 7 jours (ou en retard)</h2>
            {k.soon.length === 0 ? <p className="text-sm text-stone-500">Aucune.</p> : (
              <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
                {k.soon.slice(0, 10).map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-3 py-1.5">
                    <Link to="/commandes" className="font-medium hover:underline">{o.number ?? `#${o.id}`}</Link>
                    <span className={o.delivery_date! < today ? "font-medium text-red-600" : "text-stone-500"}>{formatDateFr(o.delivery_date)}</span>
                    <Badge>{o.status ?? "—"}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-stone-400">Vos modules</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((m) => (
          <Link key={m.key} to={m.path} className="group rounded-xl border border-stone-200 bg-white p-4 transition hover:border-amber-400 hover:shadow-sm dark:border-stone-800 dark:bg-stone-900">
            <div className="flex items-center gap-3">
              <span className="rounded-lg bg-stone-100 p-2 text-stone-700 group-hover:bg-amber-100 dark:bg-stone-800 dark:text-stone-300"><m.icon className="h-4 w-4" aria-hidden /></span>
              <div className="font-medium">{m.label}</div>
            </div>
            <p className="mt-2 text-sm text-stone-500">{m.description}</p>
          </Link>
        ))}
      </div>
    </>
  );
}

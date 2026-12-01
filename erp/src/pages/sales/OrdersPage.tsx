import { useState } from "react";
import { useNavigate } from "react-router";
import { Plus, Receipt, Truck } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { canSeeSalePrices } from "../../auth/roles";
import { useCollection, useLines, saveDocConfirmed } from "../../data/store";
import { deliverOrder, invoiceFromOrder } from "../../data/sales";
import type { DocLine, Invoice, Order, Task } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal } from "../../components/Modal";
import { LinesTable, TotalsBox } from "../../components/LinesEditor";
import { Alert, Button, PageHeader, Select } from "../../components/ui";
import { formatDateFr, formatDzd, localDate } from "../../domain/dates";
import { computeTotals, ORDER_STATUSES } from "../../domain/sales";
import { SalesDocForm } from "./SalesDocForm";
import { hasRole, PrintButton, SALES_ROLES, StatusBadge, useSalesRefs } from "./common";
import { OrderProduction } from "../production/OrderProduction";

const STATUS_ROLES = [...SALES_ROLES, "LOGISTIQUE"] as const;

function DeliverDialog({ order, lines, onClose }: { order: Order; lines: DocLine[]; onClose: () => void }) {
  const { user } = useAuth();
  const [withStock, setWithStock] = useState(!order.stock_out);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setError(null);
    try { await deliverOrder(order, lines, user!.uid, withStock); onClose(); }
    catch (e) { setError(authErrorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Livrer ${order.number ?? ""}`}
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={go} disabled={busy}><Truck className="h-4 w-4" aria-hidden />{busy ? "Enregistrement…" : "Confirmer la livraison"}</Button></>}>
      <p className="text-sm">La commande passera au statut « Livrée ».</p>
      {order.stock_out
        ? <p className="mt-3 text-sm text-stone-500">Les produits ont déjà été sortis du stock pour cette commande.</p>
        : <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={withStock} onChange={(e) => setWithStock(e.target.checked)} />
            <span>Sortir les produits livrés du stock ({lines.filter((l) => l.product_id).length} ligne(s)).<br />
              <span className="text-xs text-stone-500">Décochez si la sortie a déjà été faite dans l'ancien logiciel.</span></span>
          </label>}
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Modal>
  );
}

function OrderDetail({ order, refs, invoices, tasks, onEdit, onClose }: {
  order: Order; refs: ReturnType<typeof useSalesRefs>; invoices: Invoice[]; tasks: Task[];
  onEdit: (lines: DocLine[]) => void; onClose: () => void;
}) {
  const { role } = useAuth();
  const navigate = useNavigate();
  const lines = useLines<DocLine>("order_items", "order_id", order.id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const showPrices = canSeeSalePrices(role);
  const canEdit = hasRole(role, SALES_ROLES);
  const canStatus = hasRole(role, STATUS_ROLES);
  const closed = order.status === "Annulée" || order.status === "Livrée";
  const totals = computeTotals(lines.items, { discount_pct: order.discount_pct, tva_pct: order.tva_pct });
  const orderInvoices = invoices.filter((f) => String(f.order_id) === order.id);
  const activeInvoice = orderInvoices.find((f) => f.status !== "Annulée");

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(authErrorMessage(e)); } finally { setBusy(false); }
  };
  const makeInvoice = () => run(async () => {
    const id = await invoiceFromOrder(order, lines.items);
    onClose();
    navigate(`/factures?ouvrir=${id}`);
  });

  return (
    <Modal open onClose={onClose} title={`Commande ${order.number ?? order.id}`} wide
      footer={<>
        {showPrices && <PrintButton kind="commande" id={order.id} label="Bon de commande" />}
        <PrintButton kind="bl" id={order.id} label="Bon de livraison" />
        <a href={`/imprimer/debit/${order.id}`} target="_blank" rel="noopener" className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800">Fiche de débit</a>
        {canEdit && !closed && <Button variant="secondary" onClick={() => onEdit(lines.items)} disabled={lines.loading}>Modifier</Button>}
        {canStatus && order.status !== "Livrée" && order.status !== "Annulée" && <Button onClick={() => setDelivering(true)} disabled={lines.loading}><Truck className="h-4 w-4" aria-hidden />Livrer</Button>}
      </>}>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge status={order.status} />
        <span>Client : <strong>{refs.clientName(order.client_id)}</strong></span>
        <span className="text-stone-500">Du {formatDateFr(order.date)}{order.delivery_date ? ` · livraison prévue le ${formatDateFr(order.delivery_date)}` : ""}</span>
        {order.payment && <span className="text-stone-500">Règlement : {order.payment}</span>}
        {order.stock_out && <span className="text-stone-500">Stock sorti</span>}
      </div>
      <LinesTable lines={lines.items} products={refs.products.items} showPrices={showPrices} />
      {showPrices && <div className="mt-4"><TotalsBox totals={totals} label={totals.tva > 0 ? "Total TTC" : "Total"} /></div>}
      {order.notes && <p className="mt-4 whitespace-pre-line rounded-lg bg-stone-50 p-3 text-sm dark:bg-stone-800">{order.notes}</p>}

      {showPrices && (
        <div className="mt-5 border-t border-stone-200 pt-4 text-sm dark:border-stone-800">
          <h3 className="mb-2 font-medium">Facturation</h3>
          {orderInvoices.length === 0 && <p className="text-stone-500">Pas encore de facture.</p>}
          <ul className="space-y-1">
            {orderInvoices.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3">
                <button className="font-medium hover:underline" onClick={() => { onClose(); navigate(`/factures?ouvrir=${f.id}`); }}>{f.number || "Brouillon"}</button>
                <StatusBadge status={f.status} /><span className="tabular-nums">{formatDzd(f.total_ttc)}</span>
              </li>
            ))}
          </ul>
          {!activeInvoice && order.status !== "Annulée" && hasRole(role, ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"]) && (
            <Button className="mt-3" variant="secondary" onClick={makeInvoice} disabled={busy || lines.loading}><Receipt className="h-4 w-4" aria-hidden />Créer la facture</Button>
          )}
        </div>
      )}

      <OrderProduction order={order} lines={lines.items} products={refs.products.items} tasks={tasks.filter((t) => String(t.order_id) === order.id)} />

      {canStatus && !closed && (
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
          <span className="text-sm text-stone-500">Statut :</span>
          <Select className="w-auto" value={order.status ?? "Nouvelle"} disabled={busy} aria-label="Statut de la commande"
            onChange={(e) => run(() => saveDocConfirmed("orders", order.id, { status: e.target.value }))}>
            {ORDER_STATUSES.filter((s) => s !== "Livrée").map((s) => <option key={s}>{s}</option>)}
          </Select>
        </div>
      )}
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
      {delivering && <DeliverDialog order={order} lines={lines.items} onClose={() => setDelivering(false)} />}
    </Modal>
  );
}

export function OrdersPage() {
  const { role } = useAuth();
  const refs = useSalesRefs();
  const orders = useCollection<Order>("orders");
  const invoices = useCollection<Invoice>(hasRole(role, ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"]) ? "invoices" : null);
  const tasks = useCollection<Task>("tasks");
  const canEdit = hasRole(role, SALES_ROLES);
  const showPrices = canSeeSalePrices(role);
  const [status, setStatus] = useState("en cours");
  const [viewing, setViewing] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ order: Order | null; lines: DocLine[] } | null>(null);
  const today = localDate();

  const rows = orders.items.filter((o) =>
    status === "tous" ? true : status === "en cours" ? !["Livrée", "Annulée"].includes(o.status ?? "") : o.status === status);
  const columns: Column<Order>[] = [
    { key: "number", header: "N°", value: (o) => o.number ?? o.id, cell: (o) => <span className="font-medium">{o.number ?? `#${o.id}`}</span> },
    { key: "client", header: "Client", value: (o) => refs.clientName(o.client_id), cell: (o) => refs.clientName(o.client_id) },
    { key: "date", header: "Date", value: (o) => o.date, cell: (o) => formatDateFr(o.date), hideOnMobile: true },
    { key: "delivery", header: "Livraison", value: (o) => o.delivery_date, hideOnMobile: true,
      cell: (o) => o.delivery_date ? <span className={o.delivery_date < today && !["Livrée", "Annulée"].includes(o.status ?? "") ? "font-medium text-red-600" : ""}>{formatDateFr(o.delivery_date)}</span> : "—" },
    { key: "status", header: "Statut", value: (o) => o.status, cell: (o) => <StatusBadge status={o.status} /> },
    ...(showPrices ? [{ key: "total", header: "Montant", align: "right" as const, value: (o: Order) => o.total ?? o.total_ht ?? 0, cell: (o: Order) => formatDzd(o.total ?? o.total_ht) }] : []),
  ];
  const current = viewing ? orders.items.find((o) => o.id === viewing) : null;

  return (
    <>
      <PageHeader title="Commandes" description="Commandes clients, fabrication, livraison et facturation"
        actions={canEdit && <Button onClick={() => setEditing({ order: null, lines: [] })}><Plus className="h-4 w-4" aria-hidden />Nouvelle commande</Button>} />
      {orders.error && <div className="mb-4"><Alert tone="danger">{orders.error}</Alert></div>}
      <DataTable exportName="commandes" rows={rows} columns={columns} loading={orders.loading} empty="Aucune commande." onRowClick={(o) => setViewing(o.id)}
        initialSort={{ key: "date", dir: "desc" }} searchPlaceholder="N°, client…"
        toolbar={<Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer par statut">
          <option value="en cours">En cours</option><option value="tous">Toutes</option>
          {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
        </Select>} />
      {current && <OrderDetail order={current} refs={refs} invoices={invoices.items} tasks={tasks.items} onClose={() => setViewing(null)}
        onEdit={(lines) => { setEditing({ order: current, lines }); setViewing(null); }} />}
      {editing && <SalesDocForm kind="commande" existing={editing.order as never} existingLines={editing.lines}
        clients={refs.clients.items} products={refs.products.items} defaultTva={refs.defaultTva}
        onClose={() => setEditing(null)} onSaved={(id) => setViewing(id)} />}
    </>
  );
}

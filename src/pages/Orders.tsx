import { useState } from "react";
import { api, canWrite, CHANNELS, dateFr, dtFr, dzd, PAYMENTS, seesMoney, todayDz, type Client, type Me, type Order, type OrderLine, type PlanResult, type Product } from "../api";
import { useData } from "../useData";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageTitle, Select, Textarea } from "../ui";
import { ClientForm } from "./Clients";

const FILTERS = [["en_cours", "En cours"], ["En attente matière", "Attente matière"], ["En attente", "En attente"], ["Planifiée", "Planifiées"], ["En fabrication", "En fabrication"], ["Prête", "Prêtes"], ["Livrée", "Livrées"], ["", "Toutes"]] as const;

export function Orders({ me }: { me: Me }) {
  const [filter, setFilter] = useState<string>("en_cours");
  const { data, error, reload } = useData<Order[]>(`/orders${filter ? `?status=${encodeURIComponent(filter)}` : ""}`);
  const [open, setOpen] = useState<number | "new" | null>(null);
  return (
    <>
      <PageTitle title="Commandes" action={canWrite(me.role) && <Button onClick={() => setOpen("new")}>+ Nouvelle commande</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 text-sm ${filter === k ? "bg-stone-900 text-white" : "bg-white ring-1 ring-stone-300"}`}>{l}</button>)}
      </div>
      {error && <Alert>{error}</Alert>}
      {!data ? <Loading /> : !data.length ? <Empty>Aucune commande.</Empty> : (
        <div className="space-y-2">
          {data.map((o) => (
            <button key={o.id} onClick={() => setOpen(o.id)} className="block w-full rounded-xl bg-white p-4 text-left ring-1 ring-stone-200 hover:ring-amber-400">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{o.number}</span><Badge status={o.status} />
                <span className="text-sm text-stone-600">{o.client_name}</span>
                <span className="ml-auto text-sm font-semibold">{seesMoney(me.role) ? dzd(o.total) : ""}</span>
              </div>
              <div className="mt-1 text-xs text-stone-500">Commande du {dateFr(o.date)} · livraison {dateFr(o.delivery_date)} · {o.channel}</div>
              {o.plan_note && <div className="mt-1 text-sm text-stone-700">{o.plan_note}</div>}
            </button>
          ))}
        </div>
      )}
      {open === "new" && <OrderForm me={me} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); void reload(); }} />}
      {typeof open === "number" && <OrderView id={open} me={me} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}

function OrderView({ id, me, onClose, onChanged }: { id: number; me: Me; onClose: () => void; onChanged: () => void }) {
  const { data: o, error, reload } = useData<Order>(`/orders/${id}`, 0);
  const [edit, setEdit] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (path: string, ok?: string) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<PlanResult & { replanned?: unknown[] }>(`/orders/${id}/${path}`, { method: "POST" });
      setMsg({ tone: "info", text: r.note ?? ok ?? "Fait." }); await reload(); onChanged();
    } catch (e) { setMsg({ tone: "danger", text: (e as Error).message }); } finally { setBusy(false); }
  };
  if (edit && o) return <OrderForm me={me} order={o} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); void reload(); onChanged(); }} />;
  const w = canWrite(me.role);
  return (
    <Modal title={o ? `Commande ${o.number}` : "Commande"} onClose={onClose} wide>
      {error && <Alert>{error}</Alert>}
      {!o ? <Loading /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2"><Badge status={o.status} /><span className="font-medium">{o.client_name}</span>{o.client_phone && <a href={`tel:${o.client_phone}`} className="text-sm text-amber-700">{o.client_phone}</a>}</div>
          {o.plan_note && <Alert tone="info">{o.plan_note}</Alert>}
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div><div className="text-xs text-stone-500">Date</div>{dateFr(o.date)}</div>
            <div><div className="text-xs text-stone-500">Livraison souhaitée</div>{dateFr(o.delivery_date)}</div>
            <div><div className="text-xs text-stone-500">Fabrication prévue</div>{o.planned_start ? `${dtFr(o.planned_start)} → ${dtFr(o.planned_end)}` : "—"}</div>
            <div><div className="text-xs text-stone-500">Paiement</div>{o.payment}</div>
          </div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="py-1">Article</th><th className="py-1 text-right">Qté</th>{seesMoney(me.role) && <><th className="py-1 text-right">P.U.</th><th className="py-1 text-right">Total</th></>}</tr></thead>
            <tbody>{o.lines?.map((l) => (
              <tr key={l.id} className="border-t border-stone-100"><td className="py-2">{l.label}{!l.product_id && <span className="ml-2 text-xs text-red-600">sans fiche produit</span>}{!!l.from_stock && <span className="ml-2 text-xs text-emerald-700">{l.from_stock} pris en stock</span>}</td>
                <td className="py-2 text-right">{l.qty}</td>{seesMoney(me.role) && <><td className="py-2 text-right">{dzd(l.unit_price)}</td><td className="py-2 text-right">{dzd((l.unit_price ?? 0) * l.qty)}</td></>}</tr>))}
            </tbody>
          </table>
          {seesMoney(me.role) && <div className="text-right text-sm">Total <strong>{dzd(o.total)}</strong> · acompte {dzd(o.deposit)} · reste <strong>{dzd((o.total ?? 0) - (o.deposit ?? 0))}</strong></div>}
          {o.notes && <p className="text-sm text-stone-600">{o.notes}</p>}
          {w && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-stone-100 pt-3">
              {!["En fabrication", "Prête", "Livrée", "Annulée"].includes(o.status) && <Button variant="secondary" onClick={() => setEdit(true)} disabled={busy}>Modifier</Button>}
              {o.status !== "Livrée" && o.status !== "Annulée" && <Button variant="danger" disabled={busy} onClick={() => confirm("Annuler cette commande ? Les tâches et réservations seront libérées.") && act("cancel", "Commande annulée.")}>Annuler la commande</Button>}
              {o.status === "Nouvelle" && <Button disabled={busy} onClick={() => act("confirm")}>Confirmer et planifier</Button>}
              {["Confirmée", "En attente matière", "En attente", "Planifiée"].includes(o.status) && <Button variant="secondary" disabled={busy} onClick={() => act("replan")}>Replanifier</Button>}
              {o.status === "Prête" && <Button disabled={busy} onClick={() => act("deliver", "Commande livrée.")}>Marquer livrée</Button>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

const emptyLine = (): OrderLine => ({ label: "", qty: 1, unit_price: 0, product_id: null });

function OrderForm({ me, order, onClose, onSaved }: { me: Me; order?: Order; onClose: () => void; onSaved: () => void }) {
  const clients = useData<Client[]>("/clients", 0);
  const products = useData<Product[]>("/products", 0);
  const [f, setF] = useState<Partial<Order>>(order ?? { date: todayDz(), channel: "Direct", payment: "À la livraison", deposit: 0 });
  const [lines, setLines] = useState<OrderLine[]>(order?.lines?.length ? order.lines : [emptyLine()]);
  const [confirmNow, setConfirmNow] = useState(!order);
  const [newClient, setNewClient] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const total = lines.reduce((s, l) => s + l.qty * (l.unit_price ?? 0), 0);
  const setLine = (i: number, p: Partial<OrderLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const pickProduct = (i: number, id: string) => {
    const p = products.data?.find((x) => x.id === Number(id));
    setLine(i, p ? { product_id: p.id, label: p.name, unit_price: p.price ?? 0, variante_id: p.variante_id } : { product_id: null });
  };
  const save = async () => {
    setBusy(true); setError(null);
    const body = { ...f, status: confirmNow ? "Confirmée" : "Nouvelle", lines };
    try {
      if (order) {
        await api(`/orders/${order.id}`, { method: "PUT", body });
        if (confirmNow) await api(`/orders/${order.id}/confirm`, { method: "POST" });
      } else await api("/orders", { body });
      onSaved();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal title={order ? `Modifier ${order.number}` : "Nouvelle commande"} onClose={onClose} wide>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {order && order.status !== "Nouvelle" && <Alert tone="info">Modifier cette commande annule sa planification : elle sera replanifiée si vous cochez « Confirmer ».</Alert>}
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Client">
            <Select value={f.client_id ?? ""} onChange={(e) => setF({ ...f, client_id: Number(e.target.value) })}>
              <option value="">— choisir —</option>
              {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? ` (${c.city})` : ""}</option>)}
            </Select>
          </Field>
          <div className="flex items-end"><Button variant="secondary" onClick={() => setNewClient(true)}>+ Client</Button></div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Date"><Input type="date" value={f.date ?? ""} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Livraison souhaitée"><Input type="date" value={f.delivery_date ?? ""} onChange={(e) => setF({ ...f, delivery_date: e.target.value })} /></Field>
          <Field label="Canal"><Select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>{CHANNELS.map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <Field label="Paiement"><Select value={f.payment} onChange={(e) => setF({ ...f, payment: e.target.value })}>{PAYMENTS.map((x) => <option key={x}>{x}</option>)}</Select></Field>
        </div>
        <Card className="space-y-2">
          <div className="text-sm font-semibold">Articles</div>
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-12 items-end gap-2">
              <div className="col-span-12 sm:col-span-5">
                <Select value={l.product_id ?? ""} onChange={(e) => pickProduct(i, e.target.value)} aria-label="Produit">
                  <option value="">— produit —</option>{products.data?.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
                {!l.product_id && <Input className="mt-1" placeholder="ou libellé libre (non planifiable)" value={l.label} onChange={(e) => setLine(i, { label: e.target.value })} />}
              </div>
              <div className="col-span-3 sm:col-span-2"><Input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} aria-label="Quantité" /></div>
              <div className="col-span-5 sm:col-span-3"><Input type="number" min={0} value={l.unit_price ?? 0} onChange={(e) => setLine(i, { unit_price: Number(e.target.value) })} aria-label="Prix unitaire" /></div>
              <div className="col-span-4 sm:col-span-2 text-right"><Button variant="ghost" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [emptyLine()])}>Retirer</Button></div>
            </div>
          ))}
          <Button variant="secondary" onClick={() => setLines([...lines, emptyLine()])}>+ Ajouter un article</Button>
          <div className="text-right text-sm">Total : <strong>{dzd(total)}</strong></div>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Acompte versé (DA)"><Input type="number" min={0} value={f.deposit ?? 0} onChange={(e) => setF({ ...f, deposit: Number(e.target.value) })} /></Field>
          <Field label="Notes"><Textarea rows={1} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmNow} onChange={(e) => setConfirmNow(e.target.checked)} className="h-4 w-4" />Commande confirmée : vérifier le stock et planifier la fabrication tout de suite</label>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={save} disabled={busy || me.role === "ATELIER"}>{busy ? "Un instant…" : "Enregistrer"}</Button></div>
      </div>
      {newClient && <ClientForm client={{ kind: "Particulier" }} onClose={() => setNewClient(false)} onSaved={async (id) => { setNewClient(false); await clients.reload(); setF((x) => ({ ...x, client_id: id })); }} />}
    </Modal>
  );
}

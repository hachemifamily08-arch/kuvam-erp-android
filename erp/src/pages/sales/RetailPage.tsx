import { useMemo, useState, type FormEvent } from "react";
import { Ban, Plus } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { useCollection, useLines } from "../../data/store";
import { cancelRetailSale, createRetailSale, RETAIL_PAYMENTS, saleStatus } from "../../data/retail";
import type { Carrier, DocLine, Sale, Shipment } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, TextArea } from "../../components/Modal";
import { LinesEditor, LinesTable, newEditLine, toSaleLines, TotalsBox, totalsOf, type EditLine } from "../../components/LinesEditor";
import { Alert, Button, Field, Input, PageHeader, Select } from "../../components/ui";
import { parseNumber } from "../../domain/business";
import { formatDateFr, formatDzd, localDate } from "../../domain/dates";
import { WILAYAS } from "../../domain/wilayas";
import { hasRole, PrintButton, SALES_ROLES, Stat, StatusBadge, useSalesRefs } from "./common";

function RetailForm({ refs, carriers, onClose, onSaved }: {
  refs: ReturnType<typeof useSalesRefs>; carriers: Carrier[]; onClose: () => void; onSaved: (id: string) => void;
}) {
  const { user } = useAuth();
  const [d, setD] = useState({
    date: localDate(), channel: "En ligne", customer_name: "", customer_phone: "", wilaya: "", commune: "", address: "",
    payment: "COD", delivery_fee: "", carrier_id: carriers.find((c) => c.active !== false)?.id ?? "", notes: "", client_id: "",
  });
  const [lines, setLines] = useState<EditLine[]>([newEditLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof d, v: string) => setD((x) => ({ ...x, [k]: v }));
  const totals = totalsOf(lines, {});
  const cod = d.payment === "COD";
  const fee = parseNumber(d.delivery_fee) ?? 0;

  const pickClient = (id: string) => {
    const c = refs.clientById.get(id);
    setD((x) => ({ ...x, client_id: id, ...(c ? { customer_name: c.name, customer_phone: c.phone ?? "", address: c.address ?? "" } : {}) }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (d.channel === "En ligne" && (!d.customer_name.trim() || !d.customer_phone.trim())) return setError("Nom et téléphone du client obligatoires pour une vente en ligne.");
    if (cod && !d.wilaya.trim()) return setError("Indiquez la wilaya de livraison.");
    setBusy(true); setError(null);
    try {
      const r = await createRetailSale({
        date: d.date, channel: d.channel, customer_name: d.customer_name, customer_phone: d.customer_phone, wilaya: d.wilaya,
        commune: d.commune, address: d.address, payment: d.payment, delivery_fee: cod ? fee : 0,
        carrier_id: cod && d.carrier_id ? Number(d.carrier_id) : null, notes: d.notes, client_id: d.client_id ? Number(d.client_id) : null,
      }, toSaleLines(lines), user!.uid);
      onSaved(r.id);
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Nouvelle vente détail" wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="retail-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer la vente"}</Button></>}>
      <form id="retail-form" onSubmit={submit} className="space-y-5" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Canal" htmlFor="r-channel">
            <Select id="r-channel" value={d.channel} onChange={(e) => { set("channel", e.target.value); if (e.target.value === "Comptoir" && d.payment === "COD") set("payment", "Espèces"); }}>
              <option>En ligne</option><option>Comptoir</option>
            </Select>
          </Field>
          <Field label="Paiement" htmlFor="r-pay">
            <Select id="r-pay" value={d.payment} onChange={(e) => set("payment", e.target.value)}>
              {RETAIL_PAYMENTS.map((p) => <option key={p} value={p}>{p === "COD" ? "COD (paiement à la livraison)" : p}</option>)}
            </Select>
          </Field>
          <Field label="Date" htmlFor="r-date"><Input id="r-date" type="date" value={d.date} onChange={(e) => set("date", e.target.value)} /></Field>
          <Field label="Client existant (facultatif)" htmlFor="r-client">
            <Select id="r-client" value={d.client_id} onChange={(e) => pickClient(e.target.value)}>
              <option value="">— Nouveau / passage —</option>
              {refs.clients.items.filter((c) => c.type === "Détail").sort((a, b) => a.name.localeCompare(b.name, "fr")).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Nom du client" htmlFor="r-name"><Input id="r-name" value={d.customer_name} onChange={(e) => set("customer_name", e.target.value)} /></Field>
          <Field label="Téléphone" htmlFor="r-phone"><Input id="r-phone" type="tel" value={d.customer_phone} onChange={(e) => set("customer_phone", e.target.value)} /></Field>
          {(d.channel === "En ligne" || cod) && <>
            <Field label="Wilaya" htmlFor="r-wilaya">
              <Input id="r-wilaya" list="wilayas" value={d.wilaya} onChange={(e) => set("wilaya", e.target.value)} />
              <datalist id="wilayas">{WILAYAS.map((w) => <option key={w} value={w} />)}</datalist>
            </Field>
            <Field label="Commune" htmlFor="r-commune"><Input id="r-commune" value={d.commune} onChange={(e) => set("commune", e.target.value)} /></Field>
            <Field label="Adresse" htmlFor="r-addr"><Input id="r-addr" value={d.address} onChange={(e) => set("address", e.target.value)} /></Field>
          </>}
          {cod && <>
            <Field label="Transporteur" htmlFor="r-carrier">
              <Select id="r-carrier" value={d.carrier_id} onChange={(e) => set("carrier_id", e.target.value)}>
                <option value="">— À choisir plus tard —</option>
                {carriers.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Frais de livraison (DA)" htmlFor="r-fee" hint="Payés par le client au livreur"><Input id="r-fee" inputMode="decimal" value={d.delivery_fee} onChange={(e) => set("delivery_fee", e.target.value)} placeholder="0" /></Field>
          </>}
        </div>
        <LinesEditor lines={lines} onChange={setLines} products={refs.products.items} />
        <TotalsBox totals={totals} label="Total articles" />
        {cod && <p className="text-right text-sm">À encaisser par le livreur : <strong>{formatDzd(totals.total_ttc + fee)}</strong></p>}
        <Field label="Note" htmlFor="r-notes"><TextArea id="r-notes" rows={2} value={d.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
        <p className="text-xs text-stone-500">Les articles sont sortis du stock dès l'enregistrement.</p>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Modal>
  );
}

function RetailDetail({ sale, shipment, refs, carriers, onClose }: {
  sale: Sale; shipment: Shipment | null; refs: ReturnType<typeof useSalesRefs>; carriers: Carrier[]; onClose: () => void;
}) {
  const { role, user } = useAuth();
  const lines = useLines<DocLine>("sale_items", "sale_id", sale.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = saleStatus(sale, shipment);
  const canCancel = hasRole(role, SALES_ROLES) && !sale.cancelled && (!shipment || shipment.status === "À expédier");
  const cancel = async () => {
    const reason = window.prompt("Motif de l'annulation ?");
    if (!reason) return;
    setBusy(true); setError(null);
    try { await cancelRetailSale(sale, lines.items, shipment, reason, user!.uid); }
    catch (e) { setError(authErrorMessage(e)); }
    finally { setBusy(false); }
  };
  const carrier = shipment?.carrier_id ? carriers.find((c) => c.id === String(shipment.carrier_id)) : null;

  return (
    <Modal open onClose={onClose} title={`Vente ${sale.number ?? `#${sale.id}`}`} wide
      footer={<><PrintButton kind="vente" id={sale.id} label="Bon / ticket" />
        {canCancel && <Button variant="ghost" className="text-red-600" onClick={cancel} disabled={busy || lines.loading}><Ban className="h-4 w-4" aria-hidden />Annuler la vente</Button>}</>}>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Statut" value={<StatusBadge status={status} />} />
        <Stat label="Total articles" value={formatDzd(sale.total)} />
        <Stat label="Paiement" value={sale.payment ?? "—"} />
      </div>
      <div className="mb-4 space-y-1 text-sm">
        <div><strong>{sale.customer_name || (sale.client_id ? refs.clientName(sale.client_id) : "Client de passage")}</strong>{sale.customer_phone ? ` · ${sale.customer_phone}` : ""}</div>
        {(sale.wilaya || sale.address) && <div className="text-stone-500">{[sale.address, sale.commune, sale.wilaya].filter(Boolean).join(", ")}</div>}
        <div className="text-stone-500">{formatDateFr(sale.date)} · {sale.channel}</div>
        {shipment && <div className="text-stone-500">Livraison : {carrier?.name ?? "transporteur à choisir"}{shipment.tracking ? ` · suivi ${shipment.tracking}` : ""} · à encaisser {formatDzd(shipment.cod_amount)}</div>}
      </div>
      {sale.cancelled && <div className="mb-4"><Alert tone="danger">Vente annulée le {formatDateFr(sale.cancelled_at)}{sale.cancel_reason ? ` — ${sale.cancel_reason}` : ""}.</Alert></div>}
      <LinesTable lines={lines.items} products={refs.products.items} />
      {sale.notes && <p className="mt-4 whitespace-pre-line rounded-lg bg-stone-50 p-3 text-sm dark:bg-stone-800">{sale.notes}</p>}
      {shipment && <p className="mt-4 text-xs text-stone-500">Le suivi de l'expédition se fait dans Paiements & COD.</p>}
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Modal>
  );
}

export function RetailPage() {
  const { role } = useAuth();
  const refs = useSalesRefs();
  const sales = useCollection<Sale>("sales");
  const shipments = useCollection<Shipment>("shipments");
  const carriers = useCollection<Carrier>("carriers");
  const canCreate = hasRole(role, SALES_ROLES);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [filter, setFilter] = useState("tous");
  const shipBySale = useMemo(() => new Map(shipments.items.map((s) => [String(s.sale_id), s])), [shipments.items]);
  const today = localDate();
  const month = today.slice(0, 7);

  const active = sales.items.filter((s) => !s.cancelled);
  const monthTotal = active.filter((s) => (s.date ?? "").startsWith(month)).reduce((t, s) => t + Number(s.total ?? 0), 0);
  const todayCount = active.filter((s) => s.date === today).length;
  const rows = sales.items.filter((s) => {
    const st = saleStatus(s, shipBySale.get(s.id));
    if (filter === "tous") return true;
    if (filter === "cod") return !!shipBySale.get(s.id) && !["Encaissée", "Annulée", "Retournée"].includes(st);
    return st === filter;
  });
  const who = (s: Sale) => s.customer_name || (s.client_id ? refs.clientName(s.client_id) : "Client de passage");
  const columns: Column<Sale>[] = [
    { key: "number", header: "N°", value: (s) => s.number ?? s.id, cell: (s) => <span className="font-medium">{s.number ?? `#${s.id}`}</span> },
    { key: "date", header: "Date", value: (s) => s.date, cell: (s) => formatDateFr(s.date) },
    { key: "client", header: "Client", value: (s) => `${who(s)} ${s.customer_phone ?? ""}`, cell: (s) => <div><div>{who(s)}</div>{s.customer_phone && <div className="text-xs text-stone-500">{s.customer_phone}</div>}</div> },
    { key: "wilaya", header: "Wilaya", value: (s) => s.wilaya, cell: (s) => s.wilaya || "—", hideOnMobile: true },
    { key: "status", header: "Statut", value: (s) => saleStatus(s, shipBySale.get(s.id)), cell: (s) => <StatusBadge status={saleStatus(s, shipBySale.get(s.id))} /> },
    { key: "total", header: "Montant", align: "right", value: (s) => s.total ?? 0, cell: (s) => formatDzd(s.total) },
  ];
  const current = viewing ? sales.items.find((s) => s.id === viewing) : null;

  return (
    <>
      <PageHeader title="Ventes détail" description="Ventes au comptoir et en ligne, paiement à la livraison"
        actions={canCreate && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" aria-hidden />Nouvelle vente</Button>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Ventes du jour" value={todayCount} />
        <Stat label="Chiffre du mois (articles)" value={formatDzd(monthTotal)} />
        <Stat label="Colis COD en cours" value={shipments.items.filter((s) => ["À expédier", "Expédiée"].includes(s.status ?? "")).length} />
      </div>
      {sales.error && <div className="mb-4"><Alert tone="danger">{sales.error}</Alert></div>}
      <DataTable exportName="ventes-detail" rows={rows} columns={columns} loading={sales.loading} empty="Aucune vente." onRowClick={(s) => setViewing(s.id)}
        initialSort={{ key: "date", dir: "desc" }} searchPlaceholder="N°, nom, téléphone…"
        toolbar={<Select className="w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrer">
          <option value="tous">Toutes</option><option value="cod">COD en cours</option>
          {["Payée", "À expédier", "Expédiée", "Livrée", "Encaissée", "Retournée", "Annulée"].map((s) => <option key={s}>{s}</option>)}
        </Select>} />
      {current && <RetailDetail sale={current} shipment={shipBySale.get(current.id) ?? null} refs={refs} carriers={carriers.items} onClose={() => setViewing(null)} />}
      {creating && <RetailForm refs={refs} carriers={carriers.items} onClose={() => setCreating(false)} onSaved={setViewing} />}
    </>
  );
}

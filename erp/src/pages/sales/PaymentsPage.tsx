import { useMemo, useState, type FormEvent } from "react";
import { HandCoins, Plus, Trash2 } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { canAccess } from "../../auth/roles";
import { saveDocConfirmed, useCollection, useLines } from "../../data/store";
import { deletePayment } from "../../data/sales";
import { remitShipments, SHIPMENT_STATUSES, updateShipment } from "../../data/retail";
import type { Carrier, DocLine, Invoice, Payment, Sale, Shipment } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, Tabs } from "../../components/Modal";
import { Alert, Button, Field, Input, PageHeader, Select } from "../../components/ui";
import { parseNumber } from "../../domain/business";
import { formatDateFr, formatDzd, localDate } from "../../domain/dates";
import { remaining } from "../../domain/sales";
import { PaymentForm } from "./PaymentForm";
import { hasRole, PAYMENT_ROLES, Stat, StatusBadge, useSalesRefs } from "./common";

const SHIP_ROLES = ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "LOGISTIQUE"] as const;
const REMIT_ROLES = ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"] as const;
const CARRIER_ROLES = ["ADMIN", "LOGISTIQUE"] as const;

// ---------------- Encaissements ----------------

function PickInvoice({ invoices, clientName, onPick, onClose }: { invoices: Invoice[]; clientName: (id?: number | null) => string; onPick: (f: Invoice) => void; onClose: () => void }) {
  const open = invoices.filter((f) => !["Brouillon", "Annulée"].includes(f.status ?? "") && remaining(f) > 0)
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  return (
    <Modal open onClose={onClose} title="Encaisser une facture">
      {open.length === 0 && <p className="py-6 text-center text-sm text-stone-500">Aucune facture à encaisser.</p>}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {open.map((f) => (
          <li key={f.id}>
            <button className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm hover:bg-stone-50 dark:hover:bg-stone-800" onClick={() => onPick(f)}>
              <span><span className="font-medium">{f.number}</span> · {clientName(f.client_id)}</span>
              <span className="tabular-nums">reste {formatDzd(remaining(f))}</span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function PaymentsTab({ refs }: { refs: ReturnType<typeof useSalesRefs> }) {
  const { role, user } = useAuth();
  const payments = useCollection<Payment>("payments");
  const invoices = useCollection<Invoice>(canAccess(role, "factures") ? "invoices" : null);
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const [picking, setPicking] = useState(false);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const invById = useMemo(() => new Map(invoices.items.map((f) => [f.id, f])), [invoices.items]);
  const rows = payments.items.filter((p) => !month || (p.date ?? "").startsWith(month));
  const byMethod = new Map<string, number>();
  for (const p of rows) byMethod.set(p.method ?? "Autre", (byMethod.get(p.method ?? "Autre") ?? 0) + Number(p.amount));
  const total = rows.reduce((s, p) => s + Number(p.amount), 0);
  const canDelete = role === "ADMIN" || role === "COMPTABILITE";

  const remove = async (p: Payment) => {
    if (!window.confirm(`Supprimer le paiement de ${formatDzd(p.amount)} ?`)) return;
    setError(null);
    try { await deletePayment(p.id, Number(p.amount), p.invoice_id ? invById.get(String(p.invoice_id)) ?? null : null, user!.uid); }
    catch (e) { setError(authErrorMessage(e)); }
  };

  const columns: Column<Payment>[] = [
    { key: "date", header: "Date", value: (p) => p.date, cell: (p) => formatDateFr(p.date) },
    { key: "doc", header: "Document", value: (p) => (p.invoice_id ? invById.get(String(p.invoice_id))?.number : p.reference) ?? "",
      cell: (p) => (p.invoice_id ? invById.get(String(p.invoice_id))?.number ?? `Facture ${p.invoice_id}` : p.reference || "—") },
    { key: "client", header: "Client", value: (p) => refs.clientName(p.client_id), cell: (p) => (p.client_id ? refs.clientName(p.client_id) : "—"), hideOnMobile: true },
    { key: "method", header: "Mode", value: (p) => p.method, cell: (p) => p.method ?? "—" },
    { key: "amount", header: "Montant", align: "right", value: (p) => Number(p.amount), cell: (p) => <span className="font-medium">{formatDzd(p.amount)}</span> },
    ...(canDelete ? [{ key: "del", header: "", cell: (p: Payment) => (
      <button onClick={(e) => { e.stopPropagation(); remove(p); }} className="rounded p-1 text-stone-400 hover:text-red-600" aria-label="Supprimer le paiement"><Trash2 className="h-4 w-4" /></button>
    ) }] : []),
  ];

  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Stat label="Total encaissé" value={formatDzd(total)} tone="success" />
        {[...byMethod].slice(0, 3).map(([m, v]) => <Stat key={m} label={m} value={formatDzd(v)} />)}
      </div>
      {error && <div className="mb-4"><Alert tone="danger">{error}</Alert></div>}
      <DataTable exportName="encaissements" rows={rows} columns={columns} loading={payments.loading} empty="Aucun encaissement sur la période." initialSort={{ key: "date", dir: "desc" }}
        toolbar={<>
          <Input type="month" className="w-auto" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mois" />
          {hasRole(role, PAYMENT_ROLES) && canAccess(role, "factures") && <Button variant="secondary" onClick={() => setPicking(true)}><Plus className="h-4 w-4" aria-hidden />Encaisser une facture</Button>}
        </>} />
      {picking && <PickInvoice invoices={invoices.items} clientName={refs.clientName} onClose={() => setPicking(false)} onPick={(f) => { setPicking(false); setPaying(f); }} />}
      {paying && <PaymentForm invoice={paying} clientName={refs.clientName(paying.client_id)} onClose={() => setPaying(null)} />}
    </>
  );
}

// ---------------- Livraisons COD ----------------

function ShipmentDialog({ sh, sale, carriers, onClose }: { sh: Shipment; sale: Sale | null; carriers: Carrier[]; onClose: () => void }) {
  const { user } = useAuth();
  const lines = useLines<DocLine>("sale_items", "sale_id", sale?.id ?? null);
  const [d, setD] = useState({ status: sh.status ?? "À expédier", carrier_id: sh.carrier_id ? String(sh.carrier_id) : "", tracking: sh.tracking ?? "", collected: String(sh.collected || sh.cod_amount || 0), notes: sh.notes ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof d, v: string) => setD((x) => ({ ...x, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (d.status === "Retournée" && sh.status !== "Retournée" && !window.confirm("Colis retourné : les articles seront remis en stock. Continuer ?")) return;
    setBusy(true); setError(null);
    try {
      await updateShipment(sh, {
        status: d.status, carrier_id: d.carrier_id ? Number(d.carrier_id) : null, tracking: d.tracking, notes: d.notes,
        ...(d.status === "Livrée" ? { collected: parseNumber(d.collected) ?? 0 } : {}),
      }, sale, lines.items, user!.uid);
      onClose();
    } catch (e2) { setError(authErrorMessage(e2)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Colis ${sale?.number ?? ""} — ${sh.customer_name ?? sale?.customer_name ?? ""}`}
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="ship-form" disabled={busy || lines.loading}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <p className="mb-4 text-sm text-stone-600 dark:text-stone-300">{[sh.customer_phone ?? sale?.customer_phone, sale?.address, sale?.commune, sh.wilaya ?? sale?.wilaya].filter(Boolean).join(" · ")}<br />À encaisser : <strong>{formatDzd(sh.cod_amount)}</strong> (dont livraison {formatDzd(sh.delivery_fee)})</p>
      <form id="ship-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Étape" htmlFor="sh-status">
          <Select id="sh-status" value={d.status} onChange={(e) => set("status", e.target.value)} disabled={!!sh.remitted_at}>
            {SHIPMENT_STATUSES.filter((s) => s !== "Annulée").map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Transporteur" htmlFor="sh-carrier">
          <Select id="sh-carrier" value={d.carrier_id} onChange={(e) => set("carrier_id", e.target.value)}>
            <option value="">—</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="N° de suivi" htmlFor="sh-track"><Input id="sh-track" value={d.tracking} onChange={(e) => set("tracking", e.target.value)} /></Field>
        {d.status === "Livrée" && <Field label="Montant encaissé par le livreur" htmlFor="sh-coll"><Input id="sh-coll" inputMode="decimal" value={d.collected} onChange={(e) => set("collected", e.target.value)} /></Field>}
        <div className="sm:col-span-2"><Field label="Note" htmlFor="sh-notes"><Input id="sh-notes" value={d.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

function CodTab({ carriers }: { carriers: Carrier[] }) {
  const { role, user } = useAuth();
  const shipments = useCollection<Shipment>("shipments");
  const sales = useCollection<Sale>("sales");
  const [filter, setFilter] = useState("en cours");
  const [editing, setEditing] = useState<Shipment | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const saleById = useMemo(() => new Map(sales.items.map((s) => [s.id, s])), [sales.items]);
  const carrierName = (id?: number | null) => (id ? carriers.find((c) => c.id === String(id))?.name ?? "—" : "—");
  const toRemit = shipments.items.filter((s) => s.status === "Livrée" && !s.remitted_at);
  const pendingAmount = toRemit.reduce((t, s) => t + Number(s.collected ?? 0) - Number(s.delivery_fee ?? 0), 0);
  const inTransit = shipments.items.filter((s) => ["À expédier", "Expédiée"].includes(s.status ?? ""));
  const returned = shipments.items.filter((s) => s.status === "Retournée");
  const finished = shipments.items.filter((s) => ["Livrée", "Retournée"].includes(s.status ?? ""));
  const returnRate = finished.length ? Math.round((returned.length / finished.length) * 100) : 0;

  const label = (s: Shipment) => (s.remitted_at ? "Reversé" : s.status ?? "À expédier");
  const rows = shipments.items.filter((s) => {
    if (filter === "tous") return true;
    if (filter === "en cours") return ["À expédier", "Expédiée"].includes(s.status ?? "");
    if (filter === "à reverser") return s.status === "Livrée" && !s.remitted_at;
    return label(s) === filter;
  });
  const canShip = hasRole(role, SHIP_ROLES);
  const canRemit = hasRole(role, REMIT_ROLES);

  const remit = async () => {
    const items = toRemit.filter((s) => selected.has(s.id)).map((s) => ({ shipment: s, sale: s.sale_id ? saleById.get(String(s.sale_id)) ?? null : null }));
    if (items.length === 0) return;
    const date = window.prompt("Date du reversement (AAAA-MM-JJ) :", localDate());
    if (!date) return;
    setBusy(true); setMessage(null);
    try {
      const total = await remitShipments(items, date, user!.uid);
      setSelected(new Set());
      setMessage({ tone: "info", text: `${items.length} colis reversé(s) : ${formatDzd(total)} enregistrés dans les encaissements.` });
    } catch (e) { setMessage({ tone: "danger", text: authErrorMessage(e) }); } finally { setBusy(false); }
  };

  const columns: Column<Shipment>[] = [
    ...(canRemit && filter === "à reverser" ? [{ key: "sel", header: "", cell: (s: Shipment) => (
      <input type="checkbox" checked={selected.has(s.id)} onClick={(e) => e.stopPropagation()} aria-label="Sélectionner"
        onChange={(e) => setSelected((x) => { const n = new Set(x); if (e.target.checked) n.add(s.id); else n.delete(s.id); return n; })} />
    ) }] : []),
    { key: "sale", header: "Vente", value: (s) => saleById.get(String(s.sale_id))?.number ?? "", cell: (s) => <span className="font-medium">{saleById.get(String(s.sale_id))?.number ?? "—"}</span> },
    { key: "client", header: "Client", value: (s) => `${s.customer_name ?? ""} ${s.customer_phone ?? ""}`, cell: (s) => <div><div>{s.customer_name}</div><div className="text-xs text-stone-500">{s.customer_phone}</div></div> },
    { key: "wilaya", header: "Wilaya", value: (s) => s.wilaya, cell: (s) => s.wilaya || "—", hideOnMobile: true },
    { key: "carrier", header: "Transporteur", value: (s) => carrierName(s.carrier_id), cell: (s) => <div><div>{carrierName(s.carrier_id)}</div>{s.tracking && <div className="text-xs text-stone-500">{s.tracking}</div>}</div>, hideOnMobile: true },
    { key: "status", header: "Étape", value: label, cell: (s) => <StatusBadge status={label(s) === "Reversé" ? "Payée" : label(s)} /> },
    { key: "amount", header: "À encaisser", align: "right", value: (s) => Number(s.cod_amount ?? 0), cell: (s) => formatDzd(s.cod_amount) },
  ];

  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Stat label="Colis en cours" value={inTransit.length} />
        <Stat label="Livrés à reverser" value={toRemit.length} />
        <Stat label="Montant attendu du transporteur" value={formatDzd(pendingAmount)} tone={pendingAmount > 0 ? "danger" : undefined} />
        <Stat label="Taux de retour" value={`${returnRate} %`} tone={returnRate > 20 ? "danger" : undefined} />
      </div>
      {message && <div className="mb-4"><Alert tone={message.tone}>{message.text}</Alert></div>}
      <DataTable exportName="colis-cod" rows={rows} columns={columns} loading={shipments.loading} empty="Aucun colis." initialSort={{ key: "sale", dir: "desc" }}
        onRowClick={canShip ? (s) => setEditing(s) : undefined} searchPlaceholder="Nom, téléphone, wilaya…"
        toolbar={<>
          <Select className="w-auto" value={filter} onChange={(e) => { setFilter(e.target.value); setSelected(new Set()); }} aria-label="Filtrer">
            <option value="en cours">En cours</option><option value="à reverser">Livrés à reverser</option><option value="tous">Tous</option>
            {["À expédier", "Expédiée", "Livrée", "Reversé", "Retournée", "Annulée"].map((s) => <option key={s}>{s}</option>)}
          </Select>
          {canRemit && filter === "à reverser" && <Button onClick={remit} disabled={busy || selected.size === 0}><HandCoins className="h-4 w-4" aria-hidden />Reversement reçu ({selected.size})</Button>}
        </>} />
      {editing && <ShipmentDialog sh={editing} sale={editing.sale_id ? saleById.get(String(editing.sale_id)) ?? null : null} carriers={carriers} onClose={() => setEditing(null)} />}
    </>
  );
}

// ---------------- Transporteurs ----------------

function CarriersTab({ carriers, loading }: { carriers: Carrier[]; loading: boolean }) {
  const { role } = useAuth();
  const canEdit = hasRole(role, CARRIER_ROLES);
  const [editing, setEditing] = useState<Carrier | "new" | null>(null);
  const [d, setD] = useState({ name: "", phone: "", tracking_url: "", active: true });
  const [error, setError] = useState<string | null>(null);
  const open = (c: Carrier | "new") => {
    setEditing(c); setError(null);
    setD(c === "new" ? { name: "", phone: "", tracking_url: "", active: true } : { name: c.name, phone: c.phone ?? "", tracking_url: c.tracking_url ?? "", active: c.active !== false });
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (d.name.trim().length < 2) return setError("Le nom est obligatoire.");
    try { await saveDocConfirmed("carriers", editing === "new" ? null : editing!.id, d); setEditing(null); }
    catch (e2) { setError(authErrorMessage(e2)); }
  };
  const columns: Column<Carrier>[] = [
    { key: "name", header: "Transporteur", value: (c) => c.name, cell: (c) => <span className="font-medium">{c.name}</span> },
    { key: "phone", header: "Téléphone", value: (c) => c.phone, cell: (c) => c.phone || "—" },
    { key: "active", header: "", value: (c) => (c.active === false ? "Inactif" : ""), cell: (c) => (c.active === false ? <StatusBadge status="Inactif" /> : null) },
  ];
  return (
    <>
      <DataTable rows={carriers} columns={columns} loading={loading} empty="Aucun transporteur. Ajoutez par exemple Yalidine, ZR Express…"
        onRowClick={canEdit ? open : undefined}
        toolbar={canEdit && <Button variant="secondary" onClick={() => open("new")}><Plus className="h-4 w-4" aria-hidden />Ajouter</Button>} />
      {editing && (
        <Modal open onClose={() => setEditing(null)} title={editing === "new" ? "Nouveau transporteur" : editing.name}
          footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Annuler</Button><Button type="submit" form="carrier-form">Enregistrer</Button></>}>
          <form id="carrier-form" onSubmit={save} className="space-y-4" noValidate>
            <Field label="Nom" htmlFor="cr-name"><Input id="cr-name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} autoFocus /></Field>
            <Field label="Téléphone" htmlFor="cr-phone"><Input id="cr-phone" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} /></Field>
            <Field label="Lien de suivi (facultatif)" htmlFor="cr-url"><Input id="cr-url" value={d.tracking_url} onChange={(e) => setD({ ...d, tracking_url: e.target.value })} placeholder="https://…" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} /> Actif</label>
            {error && <Alert tone="danger">{error}</Alert>}
          </form>
        </Modal>
      )}
    </>
  );
}

export function PaymentsPage() {
  const refs = useSalesRefs();
  const carriers = useCollection<Carrier>("carriers");
  const [tab, setTab] = useState<"encaissements" | "cod" | "transporteurs">("encaissements");
  return (
    <>
      <PageHeader title="Paiements & COD" description="Encaissements, colis en paiement à la livraison, reversements des transporteurs" />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "encaissements", label: "Encaissements" }, { key: "cod", label: "Livraisons COD" }, { key: "transporteurs", label: "Transporteurs", count: carriers.items.length }]} />
      {tab === "encaissements" && <PaymentsTab refs={refs} />}
      {tab === "cod" && <CodTab carriers={carriers.items} />}
      {tab === "transporteurs" && <CarriersTab carriers={carriers.items} loading={carriers.loading} />}
    </>
  );
}

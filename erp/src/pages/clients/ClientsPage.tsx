import { useMemo, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { canAccess } from "../../auth/roles";
import { useCollection, saveDocConfirmed } from "../../data/store";
import type { Client, InvoiceLite, OrderLite } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, Tabs, TextArea } from "../../components/Modal";
import { Alert, Badge, Button, Field, Input, PageHeader, Select } from "../../components/ui";
import { clientBalance, parseNumber } from "../../domain/business";
import { formatDateFr, formatDzd } from "../../domain/dates";

const SALES = ["ADMIN", "COMMERCIAL", "VENTE_LIGNE"] as const;

type Draft = {
  name: string; phone: string; email: string; address: string; type: "Gros" | "Détail";
  credit_limit: string; payment_terms_days: string; nif: string; nis: string; rc: string; art: string; notes: string; active: boolean;
};

const toDraft = (c?: Client): Draft => ({
  name: c?.name ?? "", phone: c?.phone ?? "", email: c?.email ?? "", address: c?.address ?? "",
  // Une limite de crédit indique un client professionnel (ancien système)
  type: c?.type ?? (c ? "Gros" : "Détail"),
  credit_limit: c?.credit_limit != null ? String(c.credit_limit) : "",
  payment_terms_days: c?.payment_terms_days != null ? String(c.payment_terms_days) : "",
  nif: c?.nif ?? "", nis: c?.nis ?? "", rc: c?.rc ?? "", art: c?.art ?? "", notes: c?.notes ?? "",
  active: c?.active !== false,
});

function ClientForm({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const [d, setD] = useState<Draft>(() => toDraft(client ?? undefined));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (d.name.trim().length < 2) return setError("Le nom est obligatoire.");
    setBusy(true);
    setError(null);
    try {
      await saveDocConfirmed("clients", client?.id ?? null, {
        name: d.name, phone: d.phone, email: d.email, address: d.address, type: d.type,
        credit_limit: parseNumber(d.credit_limit) ?? null,
        payment_terms_days: parseNumber(d.payment_terms_days) ?? 0,
        nif: d.nif, nis: d.nis, rc: d.rc, art: d.art, notes: d.notes, active: d.active,
      });
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={client ? `Modifier ${client.name}` : "Nouveau client"} wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="client-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <form id="client-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Nom / raison sociale" htmlFor="c-name"><Input id="c-name" value={d.name} onChange={(e) => set("name", e.target.value)} autoFocus /></Field>
        <Field label="Type" htmlFor="c-type">
          <Select id="c-type" value={d.type} onChange={(e) => set("type", e.target.value as Draft["type"])}>
            <option value="Gros">Gros (professionnel)</option>
            <option value="Détail">Détail (particulier)</option>
          </Select>
        </Field>
        <Field label="Téléphone" htmlFor="c-phone"><Input id="c-phone" type="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
        <Field label="E-mail" htmlFor="c-email"><Input id="c-email" type="email" value={d.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Adresse" htmlFor="c-addr"><Input id="c-addr" value={d.address} onChange={(e) => set("address", e.target.value)} /></Field></div>
        {d.type === "Gros" && (
          <>
            <Field label="Limite de crédit (DA)" htmlFor="c-credit"><Input id="c-credit" inputMode="decimal" value={d.credit_limit} onChange={(e) => set("credit_limit", e.target.value)} /></Field>
            <Field label="Délai de paiement (jours)" htmlFor="c-terms"><Input id="c-terms" inputMode="numeric" value={d.payment_terms_days} onChange={(e) => set("payment_terms_days", e.target.value)} /></Field>
            <Field label="NIF" htmlFor="c-nif"><Input id="c-nif" value={d.nif} onChange={(e) => set("nif", e.target.value)} /></Field>
            <Field label="NIS" htmlFor="c-nis"><Input id="c-nis" value={d.nis} onChange={(e) => set("nis", e.target.value)} /></Field>
            <Field label="RC" htmlFor="c-rc"><Input id="c-rc" value={d.rc} onChange={(e) => set("rc", e.target.value)} /></Field>
            <Field label="Article d'imposition (ART)" htmlFor="c-art"><Input id="c-art" value={d.art} onChange={(e) => set("art", e.target.value)} /></Field>
          </>
        )}
        <div className="sm:col-span-2"><Field label="Notes internes" htmlFor="c-notes"><TextArea id="c-notes" rows={2} value={d.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.active} onChange={(e) => set("active", e.target.checked)} /> Client actif</label>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

function ClientDetail({ client, orders, invoices, canEdit, onEdit, onClose }: {
  client: Client; orders: OrderLite[]; invoices: InvoiceLite[]; canEdit: boolean; onEdit: () => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<"infos" | "commandes" | "factures">("infos");
  const myOrders = orders.filter((o) => String(o.client_id) === client.id).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const myInvoices = invoices.filter((f) => String(f.client_id) === client.id).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const balance = clientBalance(myInvoices);
  const over = client.credit_limit ? balance > client.credit_limit : false;

  return (
    <Modal open onClose={onClose} title={client.name} wide footer={canEdit ? <Button onClick={onEdit}>Modifier</Button> : undefined}>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-stone-50 p-3 dark:bg-stone-800"><div className="text-xs text-stone-500">Reste à payer</div><div className={over ? "font-semibold text-red-600" : "font-semibold"}>{formatDzd(balance)}</div></div>
        <div className="rounded-lg bg-stone-50 p-3 dark:bg-stone-800"><div className="text-xs text-stone-500">Limite de crédit</div><div className="font-semibold">{client.credit_limit ? formatDzd(client.credit_limit) : "—"}</div></div>
        <div className="rounded-lg bg-stone-50 p-3 dark:bg-stone-800"><div className="text-xs text-stone-500">Commandes</div><div className="font-semibold">{myOrders.length}</div></div>
      </div>
      {over && <div className="mb-4"><Alert tone="danger">Ce client dépasse sa limite de crédit.</Alert></div>}
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "infos", label: "Informations" }, { key: "commandes", label: "Commandes", count: myOrders.length }, { key: "factures", label: "Factures", count: myInvoices.length }]} />
      {tab === "infos" && (
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {[
            ["Type", client.type ?? "Gros"], ["Téléphone", client.phone], ["E-mail", client.email], ["Adresse", client.address],
            ["Délai de paiement", client.payment_terms_days ? `${client.payment_terms_days} jours` : ""],
            ["NIF", client.nif], ["NIS", client.nis], ["RC", client.rc], ["ART", client.art], ["Notes", client.notes],
          ].filter(([, v]) => v).map(([k, v]) => (
            <div key={k as string}><dt className="text-stone-500">{k}</dt><dd className="font-medium">{v}</dd></div>
          ))}
        </dl>
      )}
      {tab === "commandes" && (
        <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
          {myOrders.length === 0 && <li className="py-6 text-center text-stone-500">Aucune commande.</li>}
          {myOrders.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 py-2">
              <span className="font-medium">{o.number ?? `Commande ${o.id}`}</span>
              <span className="text-stone-500">{formatDateFr(o.date)}</span>
              <Badge tone={o.status === "Annulée" ? "danger" : "neutral"}>{o.status ?? "—"}</Badge>
              <span className="tabular-nums">{formatDzd(o.total ?? o.total_ht)}</span>
            </li>
          ))}
        </ul>
      )}
      {tab === "factures" && (
        <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
          {myInvoices.length === 0 && <li className="py-6 text-center text-stone-500">Aucune facture.</li>}
          {myInvoices.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 py-2">
              <span className="font-medium">{f.number ?? f.id}</span>
              <span className="text-stone-500">{formatDateFr(f.date)}</span>
              <Badge tone={f.status === "Payée" ? "success" : f.status === "Annulée" ? "danger" : "warning"}>{f.status ?? "—"}</Badge>
              <span className="tabular-nums">{formatDzd(f.total_ttc)}</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export function ClientsPage() {
  const { role } = useAuth();
  const clients = useCollection<Client>("clients");
  const canSeeSales = canAccess(role, "commandes");
  const orders = useCollection<OrderLite>(canSeeSales ? "orders" : null);
  const invoices = useCollection<InvoiceLite>(canAccess(role, "factures") ? "invoices" : null);
  const canEdit = !!role && (SALES as readonly string[]).includes(role);
  const [typeFilter, setTypeFilter] = useState<"tous" | "Gros" | "Détail">("tous");
  const [editing, setEditing] = useState<Client | null | "new">(null);
  const [viewing, setViewing] = useState<Client | null>(null);

  const balances = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of clients.items) m.set(c.id, clientBalance(invoices.items.filter((f) => String(f.client_id) === c.id)));
    return m;
  }, [clients.items, invoices.items]);

  // Les clients de l'ancien système sont des clients gros.
  const typeOf = (c: Client) => c.type ?? "Gros";
  const rows = clients.items.filter((c) => typeFilter === "tous" || typeOf(c) === typeFilter);

  const columns: Column<Client>[] = [
    { key: "name", header: "Client", value: (c) => c.name, cell: (c) => <div><div className="font-medium">{c.name}</div>{c.active === false && <Badge tone="danger">Inactif</Badge>}</div> },
    { key: "type", header: "Type", value: typeOf, cell: (c) => <Badge>{typeOf(c)}</Badge>, hideOnMobile: true },
    { key: "phone", header: "Téléphone", value: (c) => c.phone, cell: (c) => c.phone ? <a href={`tel:${c.phone}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{c.phone}</a> : "—" },
    { key: "address", header: "Adresse", value: (c) => c.address, cell: (c) => c.address || "—", hideOnMobile: true },
    { key: "credit", header: "Limite de crédit", align: "right", value: (c) => c.credit_limit ?? 0, cell: (c) => (c.credit_limit ? formatDzd(c.credit_limit) : "—"), hideOnMobile: true },
    ...(canAccess(role, "factures") ? [{
      key: "balance", header: "Reste à payer", align: "right" as const, value: (c: Client) => balances.get(c.id) ?? 0,
      cell: (c: Client) => {
        const b = balances.get(c.id) ?? 0;
        const over = c.credit_limit ? b > c.credit_limit : false;
        return <span className={over ? "font-semibold text-red-600" : b > 0 ? "font-medium" : "text-stone-400"}>{formatDzd(b)}</span>;
      },
    }] : []),
  ];

  return (
    <>
      <PageHeader title="Clients" description="Clients gros et détail, crédit et historique"
        actions={canEdit && <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden />Nouveau client</Button>} />
      {clients.error && <div className="mb-4"><Alert tone="danger">{clients.error}</Alert></div>}
      <DataTable exportName="clients"
        rows={rows}
        columns={columns}
        loading={clients.loading}
        empty="Aucun client pour l'instant."
        onRowClick={setViewing}
        searchPlaceholder="Nom, téléphone, adresse…"
        toolbar={
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} className="w-auto" aria-label="Filtrer par type">
            <option value="tous">Tous les clients</option><option value="Gros">Gros</option><option value="Détail">Détail</option>
          </Select>
        }
      />
      {viewing && (
        <ClientDetail client={clients.items.find((c) => c.id === viewing.id) ?? viewing} orders={orders.items} invoices={invoices.items}
          canEdit={canEdit} onEdit={() => { setEditing(viewing); setViewing(null); }} onClose={() => setViewing(null)} />
      )}
      {editing && <ClientForm client={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { BadgeCheck, Ban, Plus, Trash2, Wallet } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { useCollection, useLines } from "../../data/store";
import { cancelInvoiceWithCreditNote, deleteWithLines, validateInvoice } from "../../data/sales";
import type { CreditNote, DocLine, Invoice, Payment } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, Tabs, TextArea } from "../../components/Modal";
import { LinesTable, TotalsBox } from "../../components/LinesEditor";
import { Alert, Button, Field, PageHeader, Select } from "../../components/ui";
import { formatDateFr, formatDzd, localDate } from "../../domain/dates";
import { computeTotals, displayInvoiceStatus, INVOICE_STATUSES, remaining } from "../../domain/sales";
import { SalesDocForm } from "./SalesDocForm";
import { PaymentForm } from "./PaymentForm";
import { CREDIT_NOTE_ROLES, hasRole, INVOICE_ROLES, PAYMENT_ROLES, PrintButton, Stat, StatusBadge, useSalesRefs } from "./common";

function CancelDialog({ invoice, lines, onClose }: { invoice: Invoice; lines: DocLine[]; onClose: () => void }) {
  const { user } = useAuth();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    if (reason.trim().length < 3) return setError("Indiquez le motif de l'annulation.");
    setBusy(true); setError(null);
    try { await cancelInvoiceWithCreditNote(invoice, lines, reason.trim(), user!.uid); onClose(); }
    catch (e) { setError(authErrorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Annuler la facture ${invoice.number}`}
      footer={<><Button variant="secondary" onClick={onClose}>Retour</Button><Button variant="danger" onClick={go} disabled={busy}><Ban className="h-4 w-4" aria-hidden />{busy ? "Enregistrement…" : "Annuler et créer l'avoir"}</Button></>}>
      <p className="text-sm">Une facture validée ne peut pas être supprimée. Son annulation crée un <strong>avoir</strong> du même montant ({formatDzd(invoice.total_ttc)}), numéroté et définitif.</p>
      {Number(invoice.paid ?? 0) > 0 && <div className="mt-3"><Alert>Cette facture a déjà reçu {formatDzd(invoice.paid)} de paiements : pensez au remboursement ou à l'imputation sur une autre facture.</Alert></div>}
      <div className="mt-4"><Field label="Motif" htmlFor="cancel-reason"><TextArea id="cancel-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field></div>
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Modal>
  );
}

function InvoiceDetail({ invoice, refs, payments, onEdit, onClose }: {
  invoice: Invoice; refs: ReturnType<typeof useSalesRefs>; payments: Payment[]; onEdit: (lines: DocLine[]) => void; onClose: () => void;
}) {
  const { role, user } = useAuth();
  const lines = useLines<DocLine>("invoice_lines", "invoice_id", invoice.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const draft = invoice.status === "Brouillon";
  const cancelled = invoice.status === "Annulée";
  const canWrite = hasRole(role, INVOICE_ROLES);
  const totals = computeTotals(lines.items, { discount_pct: invoice.discount_pct, tva_pct: invoice.tva_pct, timbre: invoice.timbre });
  const status = displayInvoiceStatus(invoice, localDate());
  const myPayments = payments.filter((p) => String(p.invoice_id) === invoice.id).sort((a, b) => a.date.localeCompare(b.date));
  const client = refs.clientById.get(String(invoice.client_id));

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(authErrorMessage(e)); } finally { setBusy(false); }
  };
  const validate = () => run(async () => {
    if (lines.items.length === 0) throw new Error("La facture n'a aucune ligne.");
    if (!invoice.client_id) throw new Error("Choisissez le client avant de valider.");
    if (!window.confirm("Valider la facture ? Elle recevra son numéro définitif et ne pourra plus être modifiée.")) return;
    await validateInvoice({ ...invoice, total_ttc: totals.total_ttc }, Number(client?.payment_terms_days ?? 0), user!.uid);
  });
  const removeDraft = () => run(async () => {
    if (!window.confirm("Supprimer ce brouillon ?")) return;
    await deleteWithLines("invoices", invoice.id, lines.items.map((l) => l.id));
    onClose();
  });

  return (
    <Modal open onClose={onClose} title={invoice.number ? `Facture ${invoice.number}` : "Brouillon de facture"} wide
      footer={<>
        {!draft && <PrintButton kind="facture" id={invoice.id} />}
        {draft && canWrite && <Button variant="secondary" onClick={() => onEdit(lines.items)} disabled={lines.loading}>Modifier</Button>}
        {draft && canWrite && <Button onClick={validate} disabled={busy || lines.loading}><BadgeCheck className="h-4 w-4" aria-hidden />Valider la facture</Button>}
        {!draft && !cancelled && remaining(invoice) > 0 && hasRole(role, PAYMENT_ROLES) && <Button onClick={() => setPaying(true)}><Wallet className="h-4 w-4" aria-hidden />Encaisser</Button>}
      </>}>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Statut" value={<StatusBadge status={status} />} />
        <Stat label="Total" value={formatDzd(invoice.total_ttc)} />
        <Stat label="Payé" value={formatDzd(invoice.paid)} tone={Number(invoice.paid ?? 0) > 0 ? "success" : undefined} />
        <Stat label="Reste à payer" value={cancelled ? "—" : formatDzd(remaining(invoice))} tone={!cancelled && remaining(invoice) > 0 && !draft ? "danger" : undefined} />
      </div>
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>Client : <strong>{refs.clientName(invoice.client_id)}</strong></span>
        <span className="text-stone-500">Date : {formatDateFr(invoice.date)}</span>
        {invoice.due_date && <span className="text-stone-500">Échéance : {formatDateFr(invoice.due_date)}</span>}
      </div>
      {draft && <div className="mb-4"><Alert tone="info">Brouillon : vérifiez les lignes puis validez. Le numéro de facture est attribué à la validation.</Alert></div>}
      {cancelled && <div className="mb-4"><Alert tone="danger">Facture annulée le {formatDateFr(invoice.cancelled_at)}{invoice.cancel_reason ? ` — ${invoice.cancel_reason}` : ""}.</Alert></div>}
      <LinesTable lines={lines.items} products={refs.products.items} />
      <div className="mt-4"><TotalsBox totals={totals} label={totals.tva > 0 || totals.timbre > 0 ? "Total TTC" : "Total"} /></div>
      {invoice.notes && <p className="mt-4 whitespace-pre-line rounded-lg bg-stone-50 p-3 text-sm dark:bg-stone-800">{invoice.notes}</p>}

      {!draft && (
        <div className="mt-5 border-t border-stone-200 pt-4 text-sm dark:border-stone-800">
          <h3 className="mb-2 font-medium">Paiements</h3>
          {myPayments.length === 0 && <p className="text-stone-500">Aucun paiement enregistré dans le nouvel ERP.</p>}
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {myPayments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span>{formatDateFr(p.date)} · {p.method}{p.reference ? ` · ${p.reference}` : ""}</span>
                <span className="font-medium tabular-nums">{formatDzd(p.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(draft && role === "ADMIN") || (!draft && !cancelled && hasRole(role, CREDIT_NOTE_ROLES)) ? (
        <div className="mt-5 flex justify-end border-t border-stone-200 pt-4 dark:border-stone-800">
          {draft
            ? <Button variant="ghost" className="text-red-600" onClick={removeDraft} disabled={busy}><Trash2 className="h-4 w-4" aria-hidden />Supprimer le brouillon</Button>
            : <Button variant="ghost" className="text-red-600" onClick={() => setCancelling(true)} disabled={lines.loading}><Ban className="h-4 w-4" aria-hidden />Annuler par un avoir</Button>}
        </div>
      ) : null}
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
      {paying && <PaymentForm invoice={invoice} clientName={refs.clientName(invoice.client_id)} onClose={() => setPaying(false)} />}
      {cancelling && <CancelDialog invoice={invoice} lines={lines.items} onClose={() => setCancelling(false)} />}
    </Modal>
  );
}

function CreditNoteDetail({ cn, refs, invoiceNumber, onClose }: { cn: CreditNote; refs: ReturnType<typeof useSalesRefs>; invoiceNumber: string; onClose: () => void }) {
  const lines = useLines<DocLine>("credit_note_lines", "credit_note_id", cn.id);
  return (
    <Modal open onClose={onClose} title={`Avoir ${cn.number ?? ""}`} wide footer={<PrintButton kind="avoir" id={cn.id} />}>
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>Client : <strong>{refs.clientName(cn.client_id)}</strong></span>
        <span className="text-stone-500">Date : {formatDateFr(cn.date)}</span>
        <span className="text-stone-500">Facture annulée : {invoiceNumber}</span>
      </div>
      {cn.reason && <p className="mb-4 text-sm">Motif : {cn.reason}</p>}
      <LinesTable lines={lines.items} products={refs.products.items} />
      <p className="mt-4 text-right text-base font-semibold">Total de l'avoir : {formatDzd(cn.total_ttc)}</p>
    </Modal>
  );
}

export function InvoicesPage() {
  const { role } = useAuth();
  const refs = useSalesRefs();
  const invoices = useCollection<Invoice>("invoices");
  const creditNotes = useCollection<CreditNote>("credit_notes");
  const payments = useCollection<Payment>("payments");
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<"factures" | "avoirs">("factures");
  const [status, setStatus] = useState("tous");
  const [viewing, setViewing] = useState<string | null>(null);
  const [viewingCn, setViewingCn] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ invoice: Invoice | null; lines: DocLine[] } | null>(null);
  const today = localDate();
  const canWrite = hasRole(role, INVOICE_ROLES);

  // Ouverture directe depuis une commande (/factures?ouvrir=ID)
  useEffect(() => {
    const id = params.get("ouvrir");
    if (id) { setViewing(id); setParams({}, { replace: true }); }
  }, [params, setParams]);

  const unpaid = invoices.items.filter((f) => !["Brouillon", "Annulée"].includes(f.status ?? ""));
  const totalDue = unpaid.reduce((s, f) => s + remaining(f), 0);
  const late = unpaid.filter((f) => displayInvoiceStatus(f, today) === "En retard");

  const rows = invoices.items.filter((f) => {
    const s = displayInvoiceStatus(f, today);
    if (status === "tous") return true;
    if (status === "impayées") return ["Émise", "Payée partiellement", "En retard"].includes(s);
    return s === status;
  });
  const columns: Column<Invoice>[] = [
    { key: "number", header: "N°", value: (f) => f.number || "", cell: (f) => <span className="font-medium">{f.number || <span className="text-stone-400">Brouillon</span>}</span> },
    { key: "client", header: "Client", value: (f) => refs.clientName(f.client_id), cell: (f) => refs.clientName(f.client_id) },
    { key: "date", header: "Date", value: (f) => f.date, cell: (f) => formatDateFr(f.date), hideOnMobile: true },
    { key: "due", header: "Échéance", value: (f) => f.due_date, cell: (f) => formatDateFr(f.due_date) || "—", hideOnMobile: true },
    { key: "status", header: "Statut", value: (f) => displayInvoiceStatus(f, today), cell: (f) => <StatusBadge status={displayInvoiceStatus(f, today)} /> },
    { key: "total", header: "Montant", align: "right", value: (f) => f.total_ttc ?? 0, cell: (f) => formatDzd(f.total_ttc) },
    { key: "rest", header: "Reste", align: "right", hideOnMobile: true, value: (f) => (f.status === "Annulée" || f.status === "Brouillon" ? 0 : remaining(f)),
      cell: (f) => (f.status === "Annulée" || f.status === "Brouillon" ? "—" : formatDzd(remaining(f))) },
  ];
  const invoiceNumber = (id?: number) => invoices.items.find((f) => f.id === String(id))?.number ?? "—";
  const cnColumns: Column<CreditNote>[] = [
    { key: "number", header: "N°", value: (c) => c.number, cell: (c) => <span className="font-medium">{c.number}</span> },
    { key: "client", header: "Client", value: (c) => refs.clientName(c.client_id), cell: (c) => refs.clientName(c.client_id) },
    { key: "invoice", header: "Facture", value: (c) => invoiceNumber(c.invoice_id), cell: (c) => invoiceNumber(c.invoice_id) },
    { key: "date", header: "Date", value: (c) => c.date, cell: (c) => formatDateFr(c.date), hideOnMobile: true },
    { key: "total", header: "Montant", align: "right", value: (c) => c.total_ttc ?? 0, cell: (c) => formatDzd(c.total_ttc) },
  ];
  const current = viewing ? invoices.items.find((f) => f.id === viewing) : null;
  const currentCn = viewingCn ? creditNotes.items.find((c) => c.id === viewingCn) : null;

  return (
    <>
      <PageHeader title="Factures" description="Factures, encaissements, avoirs et PDF"
        actions={canWrite && <Button onClick={() => setEditing({ invoice: null, lines: [] })}><Plus className="h-4 w-4" aria-hidden />Nouvelle facture</Button>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Reste à encaisser" value={formatDzd(totalDue)} tone={totalDue > 0 ? "danger" : undefined} />
        <Stat label="Factures impayées" value={unpaid.filter((f) => remaining(f) > 0).length} />
        <Stat label="En retard" value={late.length} tone={late.length ? "danger" : undefined} />
      </div>
      {invoices.error && <div className="mb-4"><Alert tone="danger">{invoices.error}</Alert></div>}
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "factures", label: "Factures", count: invoices.items.length }, { key: "avoirs", label: "Avoirs", count: creditNotes.items.length }]} />
      {tab === "factures" ? (
        <DataTable exportName="factures" rows={rows} columns={columns} loading={invoices.loading} empty="Aucune facture." onRowClick={(f) => setViewing(f.id)}
          initialSort={{ key: "date", dir: "desc" }} searchPlaceholder="N°, client…"
          toolbar={<Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer par statut">
            <option value="tous">Toutes</option><option value="impayées">Non soldées</option>
            {INVOICE_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </Select>} />
      ) : (
        <DataTable exportName="avoirs" rows={creditNotes.items} columns={cnColumns} loading={creditNotes.loading} empty="Aucun avoir." onRowClick={(c) => setViewingCn(c.id)}
          initialSort={{ key: "date", dir: "desc" }} />
      )}
      {current && <InvoiceDetail invoice={current} refs={refs} payments={payments.items} onClose={() => setViewing(null)}
        onEdit={(lines) => { setEditing({ invoice: current, lines }); setViewing(null); }} />}
      {currentCn && <CreditNoteDetail cn={currentCn} refs={refs} invoiceNumber={invoiceNumber(currentCn.invoice_id)} onClose={() => setViewingCn(null)} />}
      {editing && <SalesDocForm kind="facture" existing={editing.invoice as never} existingLines={editing.lines}
        clients={refs.clients.items} products={refs.products.items} defaultTva={refs.defaultTva}
        onClose={() => setEditing(null)} onSaved={(id) => setViewing(id)} />}
    </>
  );
}

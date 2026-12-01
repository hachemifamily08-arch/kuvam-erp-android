import { useState } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { useCollection, useLines, saveDocConfirmed } from "../../data/store";
import { convertQuoteToOrder, deleteWithLines } from "../../data/sales";
import type { DocLine, Quote } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal } from "../../components/Modal";
import { LinesTable, TotalsBox } from "../../components/LinesEditor";
import { Alert, Button, PageHeader, Select } from "../../components/ui";
import { formatDateFr, formatDzd, localDate } from "../../domain/dates";
import { computeTotals, QUOTE_STATUSES } from "../../domain/sales";
import { SalesDocForm } from "./SalesDocForm";
import { hasRole, PrintButton, SALES_ROLES, StatusBadge, useSalesRefs } from "./common";

function QuoteDetail({ quote, refs, canEdit, onEdit, onClose }: {
  quote: Quote; refs: ReturnType<typeof useSalesRefs>; canEdit: boolean; onEdit: (lines: DocLine[]) => void; onClose: () => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const lines = useLines<DocLine>("quote_items", "quote_id", quote.id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const totals = computeTotals(lines.items, { discount_pct: quote.discount_pct, tva_pct: quote.tva_pct });
  const expired = quote.valid_until && quote.valid_until < localDate() && ["Brouillon", "Envoyé"].includes(quote.status ?? "");
  const open = quote.status !== "Converti";

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(authErrorMessage(e)); } finally { setBusy(false); }
  };
  const setStatus = (status: string) => run(() => saveDocConfirmed("quotes", quote.id, { status }));
  const convert = () => run(async () => {
    if (!quote.client_id) throw new Error("Choisissez d'abord un client (bouton Modifier).");
    await convertQuoteToOrder(quote, lines.items, user!.uid);
    onClose();
    navigate("/commandes");
  });
  const remove = () => run(async () => {
    if (!confirmDelete()) return;
    await deleteWithLines("quotes", quote.id, lines.items.map((l) => l.id));
    onClose();
  });

  return (
    <Modal open onClose={onClose} title={`Devis ${quote.number ?? ""}`} wide
      footer={<>
        <PrintButton kind="devis" id={quote.id} />
        {canEdit && open && <Button variant="secondary" onClick={() => onEdit(lines.items)}>Modifier</Button>}
        {canEdit && open && <Button onClick={convert} disabled={busy || lines.loading}><ArrowRight className="h-4 w-4" aria-hidden />Transformer en commande</Button>}
      </>}>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge status={quote.status} />
        {expired && <span className="text-red-600">Validité dépassée</span>}
        <span>Client : <strong>{refs.clientName(quote.client_id)}</strong></span>
        <span className="text-stone-500">Du {formatDateFr(quote.date)}{quote.valid_until ? ` · valable jusqu'au ${formatDateFr(quote.valid_until)}` : ""}</span>
      </div>
      <LinesTable lines={lines.items} products={refs.products.items} />
      <div className="mt-4"><TotalsBox totals={totals} label={totals.tva > 0 ? "Total TTC" : "Total"} /></div>
      {quote.notes && <p className="mt-4 whitespace-pre-line rounded-lg bg-stone-50 p-3 text-sm dark:bg-stone-800">{quote.notes}</p>}
      {canEdit && open && (
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
          <span className="text-sm text-stone-500">Statut :</span>
          <Select className="w-auto" value={quote.status ?? "Brouillon"} onChange={(e) => setStatus(e.target.value)} disabled={busy} aria-label="Statut du devis">
            {QUOTE_STATUSES.filter((s) => s !== "Converti").map((s) => <option key={s}>{s}</option>)}
          </Select>
          <Button variant="ghost" className="ml-auto text-red-600" onClick={remove} disabled={busy}><Trash2 className="h-4 w-4" aria-hidden />Supprimer</Button>
        </div>
      )}
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Modal>
  );
}

const confirmDelete = () => window.confirm("Supprimer définitivement ce devis ?");

export function QuotesPage() {
  const { role } = useAuth();
  const refs = useSalesRefs();
  const quotes = useCollection<Quote>("quotes");
  const canEdit = hasRole(role, SALES_ROLES);
  const [status, setStatus] = useState("ouverts");
  const [viewing, setViewing] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ quote: Quote | null; lines: DocLine[] } | null>(null);

  const rows = quotes.items.filter((q) =>
    status === "tous" ? true : status === "ouverts" ? !["Converti", "Refusé"].includes(q.status ?? "") : q.status === status);
  const columns: Column<Quote>[] = [
    { key: "number", header: "N°", value: (q) => q.number, cell: (q) => <span className="font-medium">{q.number}</span> },
    { key: "client", header: "Client", value: (q) => refs.clientName(q.client_id), cell: (q) => refs.clientName(q.client_id) },
    { key: "date", header: "Date", value: (q) => q.date, cell: (q) => formatDateFr(q.date), hideOnMobile: true },
    { key: "status", header: "Statut", value: (q) => q.status, cell: (q) => <StatusBadge status={q.status} /> },
    { key: "total", header: "Montant", align: "right", value: (q) => q.total ?? 0, cell: (q) => formatDzd(q.total) },
  ];
  const current = viewing ? quotes.items.find((q) => q.id === viewing) : null;

  return (
    <>
      <PageHeader title="Devis" description="Propositions de prix, envoi, transformation en commande"
        actions={canEdit && <Button onClick={() => setEditing({ quote: null, lines: [] })}><Plus className="h-4 w-4" aria-hidden />Nouveau devis</Button>} />
      {quotes.error && <div className="mb-4"><Alert tone="danger">{quotes.error}</Alert></div>}
      <DataTable exportName="devis" rows={rows} columns={columns} loading={quotes.loading} empty="Aucun devis." onRowClick={(q) => setViewing(q.id)}
        initialSort={{ key: "number", dir: "desc" }} searchPlaceholder="N°, client…"
        toolbar={<Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer par statut">
          <option value="ouverts">En cours</option><option value="tous">Tous</option>
          {QUOTE_STATUSES.map((s) => <option key={s}>{s}</option>)}
        </Select>} />
      {current && <QuoteDetail quote={current} refs={refs} canEdit={canEdit} onClose={() => setViewing(null)}
        onEdit={(lines) => { setEditing({ quote: current, lines }); setViewing(null); }} />}
      {editing && <SalesDocForm kind="devis" existing={editing.quote as never} existingLines={editing.lines}
        clients={refs.clients.items} products={refs.products.items} defaultTva={refs.defaultTva}
        onClose={() => setEditing(null)} onSaved={(id) => setViewing(id)} />}
    </>
  );
}

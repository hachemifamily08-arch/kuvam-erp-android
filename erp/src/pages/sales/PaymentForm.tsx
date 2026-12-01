import { useState, type FormEvent } from "react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { recordInvoicePayment } from "../../data/sales";
import type { Invoice } from "../../data/types";
import { Modal } from "../../components/Modal";
import { Alert, Button, Field, Input, Select } from "../../components/ui";
import { parseNumber } from "../../domain/business";
import { formatDzd, localDate } from "../../domain/dates";
import { PAYMENT_METHODS, remaining } from "../../domain/sales";

export function PaymentForm({ invoice, clientName, onClose }: { invoice: Invoice; clientName: string; onClose: () => void }) {
  const { user } = useAuth();
  const rest = remaining(invoice);
  const [d, setD] = useState({ amount: String(rest), method: "Espèces", date: localDate(), reference: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof d, v: string) => setD((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = parseNumber(d.amount) ?? 0;
    if (!(amount > 0)) return setError("Saisissez un montant positif.");
    if (amount > rest + 0.005 && !window.confirm(`Le montant dépasse le reste à payer (${formatDzd(rest)}). Continuer ?`)) return;
    setBusy(true); setError(null);
    try {
      await recordInvoicePayment(invoice, { amount, method: d.method, date: d.date, reference: d.reference, notes: d.notes }, user!.uid);
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Encaissement — ${invoice.number}`}
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="payment-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer le paiement"}</Button></>}>
      <p className="mb-4 text-sm text-stone-600 dark:text-stone-300">{clientName} · reste à payer <strong>{formatDzd(rest)}</strong></p>
      <form id="payment-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Montant (DA)" htmlFor="p-amount"><Input id="p-amount" inputMode="decimal" value={d.amount} onChange={(e) => set("amount", e.target.value)} autoFocus /></Field>
        <Field label="Date" htmlFor="p-date"><Input id="p-date" type="date" value={d.date} onChange={(e) => set("date", e.target.value)} /></Field>
        <Field label="Mode de paiement" htmlFor="p-method">
          <Select id="p-method" value={d.method} onChange={(e) => set("method", e.target.value)}>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</Select>
        </Field>
        <Field label="Référence (n° chèque, virement…)" htmlFor="p-ref"><Input id="p-ref" value={d.reference} onChange={(e) => set("reference", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Note" htmlFor="p-notes"><Input id="p-notes" value={d.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

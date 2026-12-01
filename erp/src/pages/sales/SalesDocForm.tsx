// Formulaire commun : devis, commande, brouillon de facture.

import { useState, type FormEvent } from "react";
import { authErrorMessage } from "../../auth/AuthProvider";
import type { Client, DocLine, Invoice, Order, Product, Quote } from "../../data/types";
import { saveInvoiceDraft, saveOrder, saveQuote, validateLines } from "../../data/sales";
import { LinesEditor, newEditLine, toSaleLines, TotalsBox, totalsOf, type EditLine } from "../../components/LinesEditor";
import { Modal, TextArea } from "../../components/Modal";
import { Alert, Button, Field, Input, Select } from "../../components/ui";
import { parseNumber } from "../../domain/business";
import { localDate } from "../../domain/dates";
import { addDays, ORDER_PAYMENT_TERMS } from "../../domain/sales";

export type SalesKind = "devis" | "commande" | "facture";
const TITLES: Record<SalesKind, string> = { devis: "devis", commande: "commande", facture: "facture (brouillon)" };

type Existing = (Quote & Order & Invoice) | null;

export function SalesDocForm({ kind, existing, existingLines, clients, products, defaultTva, presetClientId, onClose, onSaved }: {
  kind: SalesKind;
  existing: Existing;
  existingLines: DocLine[];
  clients: Client[];
  products: Product[];
  defaultTva: number;
  presetClientId?: string;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const e = existing;
  const today = localDate();
  const [h, setH] = useState({
    client_id: e?.client_id ? String(e.client_id) : presetClientId ?? "",
    date: e?.date ?? today,
    valid_until: e?.valid_until ?? addDays(today, 15),
    delivery_date: e?.delivery_date ?? "",
    payment: e?.payment ?? "Crédit",
    channel: e?.channel ?? "Gros",
    discount_pct: e?.discount_pct ? String(e.discount_pct) : "",
    tva_pct: e ? String(e.tva_pct ?? 0) : String(defaultTva || 0),
    timbre: e?.timbre ? String(e.timbre) : "",
    notes: e?.notes ?? "",
  });
  const [lines, setLines] = useState<EditLine[]>(() => existingLines.length ? existingLines.map((l) => newEditLine(l)) : [newEditLine()]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof h, v: string) => setH((x) => ({ ...x, [k]: v }));
  const totals = totalsOf(lines, { discount_pct: h.discount_pct, tva_pct: kind === "facture" || kind === "devis" || kind === "commande" ? h.tva_pct : "0", timbre: kind === "facture" ? h.timbre : "0" });
  const client = clients.find((c) => c.id === h.client_id);
  const sortedClients = [...clients].filter((c) => c.active !== false || c.id === h.client_id).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (kind !== "devis" && !h.client_id) return setError("Choisissez le client.");
    const sl = toSaleLines(lines);
    const err = validateLines(sl);
    if (err) return setError(err);
    setBusy(true);
    setError(null);
    try {
      const header = {
        client_id: h.client_id ? Number(h.client_id) : null,
        date: h.date || today,
        discount_pct: parseNumber(h.discount_pct) ?? 0,
        tva_pct: parseNumber(h.tva_pct) ?? 0,
        notes: h.notes,
      };
      const oldIds = existingLines.map((l) => l.id);
      let id: string;
      if (kind === "devis") id = await saveQuote(e?.id ?? null, { ...header, valid_until: h.valid_until }, sl, oldIds);
      else if (kind === "commande") id = await saveOrder(e?.id ?? null, { ...header, delivery_date: h.delivery_date, payment: h.payment, channel: h.channel }, sl, oldIds);
      else id = await saveInvoiceDraft(e?.id ?? null, { ...header, timbre: parseNumber(h.timbre) ?? 0 }, sl, oldIds);
      onSaved?.(id);
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  const title = e ? `Modifier ${e.number || TITLES[kind]}` : `Nouveau ${kind === "facture" ? "brouillon de facture" : TITLES[kind]}`;
  return (
    <Modal open onClose={onClose} title={title} wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="sales-doc-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <form id="sales-doc-form" onSubmit={submit} className="space-y-5" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Field label={kind === "devis" ? "Client (facultatif)" : "Client"} htmlFor="sd-client">
              <Select id="sd-client" value={h.client_id} onChange={(ev) => set("client_id", ev.target.value)}>
                <option value="">— Choisir —</option>
                {sortedClients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Date" htmlFor="sd-date"><Input id="sd-date" type="date" value={h.date} onChange={(ev) => set("date", ev.target.value)} /></Field>
          {kind === "devis" && <Field label="Valable jusqu'au" htmlFor="sd-valid"><Input id="sd-valid" type="date" value={h.valid_until} onChange={(ev) => set("valid_until", ev.target.value)} /></Field>}
          {kind === "commande" && <>
            <Field label="Livraison prévue" htmlFor="sd-deliv"><Input id="sd-deliv" type="date" value={h.delivery_date} onChange={(ev) => set("delivery_date", ev.target.value)} /></Field>
            <Field label="Règlement" htmlFor="sd-pay">
              <Select id="sd-pay" value={h.payment} onChange={(ev) => set("payment", ev.target.value)}>
                {ORDER_PAYMENT_TERMS.map((p) => <option key={p}>{p}</option>)}
              </Select>
            </Field>
            <Field label="Canal" htmlFor="sd-channel">
              <Select id="sd-channel" value={h.channel} onChange={(ev) => set("channel", ev.target.value)}>
                <option value="Gros">Gros (professionnel)</option><option value="En ligne">En ligne</option><option value="Comptoir">Comptoir</option>
              </Select>
            </Field>
          </>}
          <Field label="Remise globale (%)" htmlFor="sd-disc"><Input id="sd-disc" inputMode="decimal" value={h.discount_pct} onChange={(ev) => set("discount_pct", ev.target.value)} placeholder="0" /></Field>
          <Field label="TVA (%)" htmlFor="sd-tva" hint="0 si vous n'êtes pas assujetti"><Input id="sd-tva" inputMode="decimal" value={h.tva_pct} onChange={(ev) => set("tva_pct", ev.target.value)} /></Field>
          {kind === "facture" && <Field label="Droit de timbre (DA)" htmlFor="sd-timbre" hint="Paiement en espèces : à confirmer avec le comptable"><Input id="sd-timbre" inputMode="decimal" value={h.timbre} onChange={(ev) => set("timbre", ev.target.value)} placeholder="0" /></Field>}
        </div>
        {client?.credit_limit && kind !== "devis" ? (
          <p className="text-xs text-stone-500">Limite de crédit de {client.name} : {client.credit_limit.toLocaleString("fr-FR")} DA</p>
        ) : null}

        <LinesEditor lines={lines} onChange={setLines} products={products} />
        <TotalsBox totals={totals} label={totals.tva > 0 || totals.timbre > 0 ? "Total TTC" : "Total"} />
        <Field label="Notes (imprimées sur le document)" htmlFor="sd-notes"><TextArea id="sd-notes" rows={2} value={h.notes} onChange={(ev) => set("notes", ev.target.value)} /></Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Modal>
  );
}

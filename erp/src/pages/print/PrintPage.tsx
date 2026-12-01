// Documents imprimables (A4) : devis, bon de commande, bon de livraison, facture, avoir, bon de vente.
// « Imprimer » puis « Enregistrer au format PDF » donne le PDF, sans serveur et même hors ligne.

import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Printer } from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { db, COMPANY_ID } from "../../firebase";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { canAccess, canSeeSalePrices } from "../../auth/roles";
import { fetchLines, type DocCol } from "../../data/sales";
import type { Client, Company, DocLine, Product } from "../../data/types";
import { formatDateFr, formatDzd } from "../../domain/dates";
import { amountInWords, computeTotals, lineTotal } from "../../domain/sales";
import { useCollection } from "../../data/store";

type Kind = "devis" | "commande" | "bl" | "facture" | "avoir" | "vente";
const SOURCE: Record<Kind, DocCol> = { devis: "quotes", commande: "orders", bl: "orders", facture: "invoices", avoir: "credit_notes", vente: "sales" };
const TITLE: Record<Kind, string> = { devis: "Devis", commande: "Bon de commande", bl: "Bon de livraison", facture: "Facture", avoir: "Facture d'avoir", vente: "Bon de vente" };

type AnyDoc = Record<string, unknown> & { id: string };

export function PrintPage() {
  const { kind: k, id } = useParams();
  const kind = (k ?? "facture") as Kind;
  const { role } = useAuth();
  const products = useCollection<Product>("products");
  const [data, setData] = useState<{ company: Company | null; docu: AnyDoc; lines: DocLine[]; client: Client | null; ref: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const showPrices = kind !== "bl" && canSeeSalePrices(role);

  useEffect(() => {
    if (!id || !(kind in SOURCE)) return;
    let alive = true;
    (async () => {
      try {
        const col = SOURCE[kind];
        const snap = await getDoc(doc(db, col, id));
        if (!snap.exists()) throw new Error("Document introuvable.");
        const docu = { ...snap.data(), id: snap.id } as AnyDoc;
        const [lines, companySnap] = await Promise.all([
          fetchLines(kind === "avoir" ? "credit_notes" : col, id),
          getDoc(doc(db, "companies", String(COMPANY_ID))),
        ]);
        let client: Client | null = null;
        if (docu.client_id && canAccess(role, "clients")) {
          const c = await getDoc(doc(db, "clients", String(docu.client_id)));
          if (c.exists()) client = { ...(c.data() as Client), id: c.id };
        }
        let ref: string | null = null;
        if (kind === "avoir" && docu.invoice_id) {
          const f = await getDoc(doc(db, "invoices", String(docu.invoice_id)));
          ref = (f.data()?.number as string) ?? null;
        }
        if (alive) setData({ company: companySnap.exists() ? ({ ...companySnap.data(), id: companySnap.id } as Company) : null, docu, lines, client, ref });
      } catch (e) {
        if (alive) setError(authErrorMessage(e));
      }
    })();
    return () => { alive = false; };
  }, [kind, id, role]);

  useEffect(() => {
    if (data) document.title = `${TITLE[kind]} ${String(data.docu.number ?? "")}`.trim();
  }, [data, kind]);

  if (error) return <p className="p-10 text-center text-red-600">{error}</p>;
  if (!data) return <p className="p-10 text-center text-stone-500">Préparation du document…</p>;

  const { company, docu, lines, client, ref } = data;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = docu as Record<string, any>;
  const totals = computeTotals(lines, { discount_pct: d.discount_pct, tva_pct: d.tva_pct, timbre: d.timbre });
  const productName = (l: DocLine) => (l.product_id ? products.items.find((p) => p.id === String(l.product_id))?.name : "") || "";
  const number = (d.number as string) || (kind === "facture" ? "BROUILLON" : `#${docu.id}`);
  const ttcLabel = totals.tva > 0 || totals.timbre > 0 ? "Total TTC" : "Total à payer";
  const customer = client
    ? { name: client.name, lines: [client.address, client.phone && `Tél. ${client.phone}`], ids: [["NIF", client.nif], ["NIS", client.nis], ["RC", client.rc], ["ART", client.art]] }
    : kind === "vente" && (d.customer_name || d.customer_phone)
      ? { name: (d.customer_name as string) || "Client", lines: [[d.address, d.commune, d.wilaya].filter(Boolean).join(", "), d.customer_phone && `Tél. ${d.customer_phone}`], ids: [] }
      : null;

  return (
    <div className="min-h-screen bg-stone-200 py-6 print:bg-white print:py-0">
      <style>{"@page { size: A4; margin: 12mm; } @media print { .no-print { display: none !important; } body { background: white; } }"}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between px-2">
        <p className="text-sm text-stone-600">Dans la fenêtre d'impression, choisissez « Enregistrer au format PDF » pour obtenir le fichier.</p>
        <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800">
          <Printer className="h-4 w-4" aria-hidden />Imprimer / PDF
        </button>
      </div>

      <article className="mx-auto flex min-h-[297mm] max-w-[210mm] flex-col bg-white p-[12mm] text-[11pt] leading-snug text-stone-900 shadow print:min-h-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-stone-900 pb-4">
          <div>
            <div className="text-xl font-bold">{company?.name ?? "Kuvam Décorations"}</div>
            {company?.activity && <div className="text-sm">{company.activity}</div>}
            <div className="mt-1 text-xs text-stone-600">
              {company?.address && <div>{company.address}</div>}
              {(company?.phone || company?.email) && <div>{[company?.phone && `Tél. ${company.phone}`, company?.email].filter(Boolean).join(" · ")}</div>}
              <div>{[["NIF", company?.nif], ["NIS", company?.nis], ["RC", company?.rc], ["ART", company?.art]].filter(([, v]) => v).map(([kk, v]) => `${kk} : ${v}`).join(" · ")}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold uppercase tracking-wide">{TITLE[kind]}</div>
            <div className="mt-1 text-lg font-semibold">N° {number}</div>
            <div className="text-sm">Date : {formatDateFr(d.date as string)}</div>
            {kind === "devis" && d.valid_until && <div className="text-sm">Valable jusqu'au : {formatDateFr(d.valid_until)}</div>}
            {kind === "facture" && d.due_date && <div className="text-sm">Échéance : {formatDateFr(d.due_date)}</div>}
            {kind === "avoir" && ref && <div className="text-sm">Annule la facture : {ref}</div>}
            {(kind === "bl" || kind === "commande") && d.delivery_date && <div className="text-sm">Livraison : {formatDateFr(d.delivery_date)}</div>}
          </div>
        </header>

        {customer && (
          <section className="ml-auto mt-5 w-[55%] rounded border border-stone-400 p-3 text-sm">
            <div className="text-xs uppercase text-stone-500">Client</div>
            <div className="text-base font-semibold">{customer.name}</div>
            {customer.lines.filter(Boolean).map((x, i) => <div key={i}>{x as string}</div>)}
            {customer.ids.filter(([, v]) => v).length > 0 && <div className="mt-1 text-xs">{customer.ids.filter(([, v]) => v).map(([kk, v]) => `${kk} : ${v}`).join(" · ")}</div>}
          </section>
        )}

        <table className="mt-6 w-full border-collapse text-sm">
          <thead>
            <tr className="bg-stone-100 text-left">
              <th className="border border-stone-400 px-2 py-1.5 w-8">#</th>
              <th className="border border-stone-400 px-2 py-1.5">Désignation</th>
              <th className="border border-stone-400 px-2 py-1.5 text-right w-16">Qté</th>
              {showPrices && <th className="border border-stone-400 px-2 py-1.5 text-right w-28">P.U. HT</th>}
              {showPrices && totals.gross !== lines.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price), 0) && <th className="border border-stone-400 px-2 py-1.5 text-right w-16">Rem.</th>}
              {showPrices && <th className="border border-stone-400 px-2 py-1.5 text-right w-32">Montant HT</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id} className="align-top">
                <td className="border border-stone-400 px-2 py-1.5 text-stone-500">{i + 1}</td>
                <td className="border border-stone-400 px-2 py-1.5">{productName(l) || l.description}{productName(l) && l.description ? <div className="text-xs text-stone-600">{l.description}</div> : null}</td>
                <td className="border border-stone-400 px-2 py-1.5 text-right tabular-nums">{l.qty}</td>
                {showPrices && <td className="border border-stone-400 px-2 py-1.5 text-right tabular-nums">{formatDzd(l.unit_price)}</td>}
                {showPrices && totals.gross !== lines.reduce((s, x) => s + Number(x.qty) * Number(x.unit_price), 0) && <td className="border border-stone-400 px-2 py-1.5 text-right">{l.discount_pct ? `${l.discount_pct} %` : ""}</td>}
                {showPrices && <td className="border border-stone-400 px-2 py-1.5 text-right tabular-nums">{formatDzd(lineTotal(l))}</td>}
              </tr>
            ))}
          </tbody>
        </table>

        {showPrices && (
          <section className="mt-4 flex justify-end">
            <table className="w-[45%] text-sm">
              <tbody>
                {totals.discount > 0 && <tr><td className="py-0.5">Total brut</td><td className="text-right tabular-nums">{formatDzd(totals.gross)}</td></tr>}
                {totals.discount > 0 && <tr><td className="py-0.5">Remise ({String(d.discount_pct)} %)</td><td className="text-right tabular-nums">−{formatDzd(totals.discount)}</td></tr>}
                <tr><td className="py-0.5">Total HT</td><td className="text-right tabular-nums">{formatDzd(totals.total_ht)}</td></tr>
                {totals.tva > 0 && <tr><td className="py-0.5">TVA {String(d.tva_pct)} %</td><td className="text-right tabular-nums">{formatDzd(totals.tva)}</td></tr>}
                {totals.timbre > 0 && <tr><td className="py-0.5">Droit de timbre</td><td className="text-right tabular-nums">{formatDzd(totals.timbre)}</td></tr>}
                {kind === "vente" && Number(d.delivery_fee ?? 0) > 0 && <tr><td className="py-0.5">Livraison</td><td className="text-right tabular-nums">{formatDzd(d.delivery_fee)}</td></tr>}
                <tr className="border-t-2 border-stone-900 text-base font-bold"><td className="py-1">{kind === "avoir" ? "Total de l'avoir" : ttcLabel}</td>
                  <td className="text-right tabular-nums">{formatDzd(totals.total_ttc + (kind === "vente" ? Number(d.delivery_fee ?? 0) : 0))}</td></tr>
              </tbody>
            </table>
          </section>
        )}

        {showPrices && (kind === "facture" || kind === "avoir" || kind === "devis") && (
          <p className="mt-4 text-sm">
            {kind === "devis" ? "Arrêté le présent devis" : kind === "avoir" ? "Arrêtée la présente facture d'avoir" : "Arrêtée la présente facture"} à la somme de :{" "}
            <strong>{amountInWords(totals.total_ttc)}</strong>.
          </p>
        )}
        {kind === "facture" && d.status === "Annulée" && <p className="mt-3 text-sm font-semibold text-red-700">FACTURE ANNULÉE{d.cancel_reason ? ` — ${d.cancel_reason}` : ""}</p>}
        {kind === "avoir" && d.reason && <p className="mt-2 text-sm">Motif : {d.reason}</p>}
        {(d.notes as string) && <p className="mt-4 whitespace-pre-line text-sm">{d.notes as string}</p>}

        <section className="mt-auto pt-10">
          {kind === "bl" ? (
            <div className="grid grid-cols-2 gap-8 text-sm">
              <div className="h-24 rounded border border-stone-400 p-2">Livré par</div>
              <div className="h-24 rounded border border-stone-400 p-2">Reçu par (nom, date, signature)</div>
            </div>
          ) : kind !== "vente" ? (
            <div className="ml-auto h-24 w-1/2 rounded border border-stone-400 p-2 text-sm">Cachet et signature</div>
          ) : null}
          {(company?.rib || company?.invoice_footer) && (
            <footer className="mt-6 border-t border-stone-300 pt-2 text-center text-xs text-stone-600">
              {company?.rib && <div>RIB : {company.rib}</div>}
              {company?.invoice_footer && <div>{company.invoice_footer}</div>}
            </footer>
          )}
        </section>
      </article>
    </div>
  );
}

// Impressions : fiches de débit (pièces d'un produit ou d'une commande) et badges QR des ouvriers.

import { useEffect, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { Printer } from "lucide-react";
import QRCode from "qrcode";
import { useCollection, useDocument, useLines } from "../../data/store";
import { usePartsMap } from "../../data/parts";
import type { Company, DocLine, Order, Product, Worker } from "../../data/types";
import { COMPANY_ID } from "../../firebase";
import { PartsTable } from "../articles/PartsPanel";
import { summarize } from "../../domain/parts";
import { formatDateFr, localDate } from "../../domain/dates";

const fmt = (n: number, d = 2) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(n);

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => { document.title = title; }, [title]);
  return (
    <div className="min-h-screen bg-stone-200 py-6 print:bg-white print:py-0">
      <style>{"@page { size: A4; margin: 10mm; } @media print { .no-print { display: none !important; } .break { break-before: page; } }"}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] justify-end px-2">
        <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white"><Printer className="h-4 w-4" aria-hidden />Imprimer / PDF</button>
      </div>
      <article className="mx-auto max-w-[210mm] bg-white p-[10mm] text-[10.5pt] text-stone-900 shadow print:p-0 print:shadow-none">{children}</article>
    </div>
  );
}

function Totals({ parts, count }: { parts: Parameters<typeof summarize>[0]; count: number }) {
  const s = summarize(parts, count);
  return (
    <div className="mt-3 rounded border border-stone-300 p-2 text-sm">
      <strong>{s.pieces}</strong> pièces · <strong>{fmt(s.area, 3)} m²</strong> de panneaux · <strong>{fmt(s.edge)} m</strong> de chant
      <ul className="mt-1 text-xs">{s.materials.map((m) => <li key={m.key}>{m.material}{m.thickness ? ` ${m.thickness} mm` : ""} : {fmt(m.area, 3)} m² ({m.pieces} pièces)</li>)}</ul>
    </div>
  );
}

/** /imprimer/pieces/:id — liste de pièces d'un produit (pour 1 meuble). */
export function PrintProductParts() {
  const { id } = useParams();
  const parts = usePartsMap();
  const product = useDocument<Product>("products", id ?? null);
  const entry = id ? parts.map.get(id) : undefined;
  if (parts.loading || product.loading) return <p className="p-10 text-center text-stone-500">Préparation…</p>;
  if (!entry) return <p className="p-10 text-center text-stone-500">Aucune liste de pièces pour ce produit.</p>;
  return (
    <Sheet title={`Débit ${product.item?.name ?? ""}`}>
      <h1 className="text-xl font-bold">Fiche de débit — {product.item?.name}</h1>
      <p className="mb-3 text-sm text-stone-600">Pour 1 meuble · {entry.source_file ?? ""} · imprimé le {formatDateFr(localDate())}</p>
      <PartsTable parts={entry.parts} />
      <Totals parts={entry.parts} count={1} />
    </Sheet>
  );
}

/** /imprimer/debit/:orderId — débit complet d'une commande (pièces × quantités commandées). */
export function PrintOrderCutList() {
  const { id } = useParams();
  const order = useDocument<Order>("orders", id ?? null);
  const lines = useLines<DocLine>("order_items", "order_id", id ?? null);
  const products = useCollection<Product>("products");
  const parts = usePartsMap();
  if (order.loading || lines.loading || parts.loading) return <p className="p-10 text-center text-stone-500">Préparation…</p>;
  const items = lines.items.filter((l) => l.product_id).map((l) => ({
    line: l, product: products.items.find((p) => p.id === String(l.product_id)), entry: parts.map.get(String(l.product_id)),
  }));
  const all = items.flatMap((x) => (x.entry?.parts ?? []).map((p) => ({ ...p, qty: p.qty * Number(x.line.qty) })));
  return (
    <Sheet title={`Débit ${order.item?.number ?? ""}`}>
      <h1 className="text-xl font-bold">Fiche de débit — commande {order.item?.number ?? `#${id}`}</h1>
      <p className="mb-3 text-sm text-stone-600">Livraison prévue : {formatDateFr(order.item?.delivery_date) || "—"} · imprimé le {formatDateFr(localDate())}</p>
      <Totals parts={all} count={1} />
      {items.map(({ line, product, entry }, i) => (
        <section key={line.id} className={i > 0 ? "mt-6" : "mt-4"}>
          <h2 className="mb-1 border-b border-stone-400 text-base font-semibold">{product?.name ?? line.description} × {line.qty}</h2>
          {entry ? <PartsTable parts={entry.parts} count={Number(line.qty)} /> : <p className="text-sm text-stone-500">Pas de liste de pièces pour ce produit.</p>}
        </section>
      ))}
    </Sheet>
  );
}

/** /imprimer/badges — badges QR des ouvriers (format carte, 8 par page). Le QR contient le code employé (OUV-1234). */
export function PrintBadges() {
  const workers = useCollection<Worker>("workers");
  const company = useDocument<Company>("companies", String(COMPANY_ID));
  const [qr, setQr] = useState<Record<string, string>>({});
  const list = workers.items.filter((w) => w.code && (w.active === undefined || Boolean(Number(w.active)))).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const only = new URLSearchParams(window.location.search).get("id");
  const shown = only ? list.filter((w) => w.id === only) : list;

  useEffect(() => {
    let alive = true;
    Promise.all(shown.map(async (w) => [w.id, await QRCode.toDataURL(w.code!, { margin: 1, width: 360, errorCorrectionLevel: "M" })] as const))
      .then((pairs) => alive && setQr(Object.fromEntries(pairs)));
    return () => { alive = false; };
  }, [shown.map((w) => w.id + w.code).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  if (workers.loading) return <p className="p-10 text-center text-stone-500">Préparation…</p>;
  return (
    <Sheet title="Badges ouvriers">
      <p className="no-print mb-3 text-sm text-stone-600">Découpez les badges et plastifiez-les. Le QR code sert au pointage et au poste atelier.</p>
      <div className="grid grid-cols-2 gap-[6mm]">
        {shown.map((w) => (
          <div key={w.id} className="flex h-[54mm] w-[85.6mm] items-center gap-3 overflow-hidden rounded-lg border-2 border-stone-900 p-3" style={{ breakInside: "avoid" }}>
            {qr[w.id] ? <img src={qr[w.id]} alt={`QR ${w.code}`} className="h-[40mm] w-[40mm]" /> : <div className="h-[40mm] w-[40mm] bg-stone-100" />}
            <div className="min-w-0">
              <div className="text-[8pt] uppercase tracking-wide text-stone-500">{company.item?.name ?? "Kuvam Décorations"}</div>
              <div className="mt-1 text-[13pt] font-bold leading-tight">{w.name}</div>
              {w.poste && <div className="text-[9pt]">{w.poste}</div>}
              <div className="mt-2 font-mono text-[11pt] font-semibold">{w.code}</div>
            </div>
          </div>
        ))}
      </div>
      {shown.length === 0 && <p className="text-center text-sm text-stone-500">Aucun employé actif avec un code.</p>}
    </Sheet>
  );
}

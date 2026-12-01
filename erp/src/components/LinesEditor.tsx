// Saisie des lignes d'un document de vente et affichage des totaux.

import { Plus, Trash2 } from "lucide-react";
import type { Product } from "../data/types";
import { computeTotals, lineTotal, type SaleLine, type Totals } from "../domain/sales";
import { formatDzd } from "../domain/dates";
import { parseNumber } from "../domain/business";
import { Button, Input, Select } from "./ui";

/** Ligne en cours de saisie (valeurs texte pour garder la frappe telle quelle). */
export interface EditLine {
  key: string;
  product_id: string;
  description: string;
  qty: string;
  unit_price: string;
  discount_pct: string;
}

let seq = 0;
export const newEditLine = (l?: Partial<SaleLine>): EditLine => ({
  key: `l${++seq}`,
  product_id: l?.product_id ? String(l.product_id) : "",
  description: l?.description ?? "",
  qty: l?.qty != null ? String(l.qty) : "1",
  unit_price: l?.unit_price != null ? String(l.unit_price) : "",
  discount_pct: l?.discount_pct ? String(l.discount_pct) : "",
});

export const toSaleLines = (ls: EditLine[]): SaleLine[] =>
  ls.map((l) => ({
    product_id: l.product_id ? Number(l.product_id) : null,
    description: l.description,
    qty: parseNumber(l.qty) ?? 0,
    unit_price: parseNumber(l.unit_price) ?? 0,
    discount_pct: parseNumber(l.discount_pct) ?? 0,
  }));

export function LinesEditor({ lines, onChange, products, showDiscount = true }: {
  lines: EditLine[];
  onChange: (ls: EditLine[]) => void;
  products: Product[];
  showDiscount?: boolean;
}) {
  const update = (key: string, patch: Partial<EditLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pick = (key: string, productId: string) => {
    const p = products.find((x) => x.id === productId);
    update(key, { product_id: productId, ...(p ? { unit_price: String(p.price ?? 0) } : {}) });
  };
  const sorted = [...products].filter((p) => p.active !== false).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[minmax(0,3fr)_5rem_7rem_5rem_7rem_2rem] gap-2 px-1 text-xs font-medium uppercase text-stone-500 sm:grid">
        <span>Article / désignation</span><span className="text-right">Qté</span><span className="text-right">Prix unit. HT</span>
        <span className="text-right">{showDiscount ? "Remise %" : ""}</span><span className="text-right">Montant</span><span />
      </div>
      {lines.map((l, i) => {
        const product = products.find((p) => p.id === l.product_id);
        const stock = product?.stock;
        return (
          <div key={l.key} className="grid grid-cols-2 gap-2 rounded-lg border border-stone-200 p-2 sm:grid-cols-[minmax(0,3fr)_5rem_7rem_5rem_7rem_2rem] sm:border-0 sm:p-0 dark:border-stone-800">
            <div className="col-span-2 space-y-1 sm:col-span-1">
              <Select value={l.product_id} onChange={(e) => pick(l.key, e.target.value)} aria-label={`Article ligne ${i + 1}`}>
                <option value="">— Désignation libre —</option>
                {sorted.map((p) => <option key={p.id} value={p.id}>{p.name}{p.ref ? ` (${p.ref})` : ""}</option>)}
              </Select>
              <Input value={l.description} onChange={(e) => update(l.key, { description: e.target.value })}
                placeholder={l.product_id ? "Précision (couleur, dimensions…)" : "Désignation"} aria-label={`Désignation ligne ${i + 1}`} />
              {product && stock !== undefined && Number(l.qty) > Number(stock) && (
                <p className="text-xs text-amber-700 dark:text-amber-400">Stock actuel : {stock} — à fabriquer : {Math.max(Number(l.qty) - Math.max(stock, 0), 0)}</p>
              )}
            </div>
            <Input inputMode="decimal" className="text-right" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} aria-label={`Quantité ligne ${i + 1}`} />
            <Input inputMode="decimal" className="text-right" value={l.unit_price} onChange={(e) => update(l.key, { unit_price: e.target.value })} aria-label={`Prix unitaire ligne ${i + 1}`} />
            {showDiscount
              ? <Input inputMode="decimal" className="text-right" value={l.discount_pct} onChange={(e) => update(l.key, { discount_pct: e.target.value })} placeholder="0" aria-label={`Remise ligne ${i + 1}`} />
              : <span className="hidden sm:block" />}
            <div className="flex items-center justify-end text-sm font-medium tabular-nums">{formatDzd(lineTotal(toSaleLines([l])[0]))}</div>
            <button type="button" onClick={() => onChange(lines.filter((x) => x.key !== l.key))}
              className="flex items-center justify-center rounded text-stone-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950" aria-label={`Supprimer la ligne ${i + 1}`}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        );
      })}
      <Button type="button" variant="secondary" onClick={() => onChange([...lines, newEditLine()])}><Plus className="h-4 w-4" aria-hidden />Ajouter une ligne</Button>
    </div>
  );
}

export function TotalsBox({ totals, label = "Total TTC" }: { totals: Totals; label?: string }) {
  const row = (k: string, v: number, strong = false) => (
    <div className={strong ? "flex justify-between border-t border-stone-200 pt-2 text-base font-semibold dark:border-stone-700" : "flex justify-between text-stone-600 dark:text-stone-300"}>
      <span>{k}</span><span className="tabular-nums">{formatDzd(v)}</span>
    </div>
  );
  return (
    <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
      {totals.discount > 0 && row("Total brut", totals.gross)}
      {totals.discount > 0 && row("Remise", -totals.discount)}
      {row("Total HT", totals.total_ht)}
      {totals.tva > 0 && row("TVA", totals.tva)}
      {totals.timbre > 0 && row("Droit de timbre", totals.timbre)}
      {row(label, totals.total_ttc, true)}
    </div>
  );
}

export const totalsOf = (lines: EditLine[], opts: { discount_pct?: string; tva_pct?: string; timbre?: string }) =>
  computeTotals(toSaleLines(lines), {
    discount_pct: parseNumber(opts.discount_pct ?? "") ?? 0,
    tva_pct: parseNumber(opts.tva_pct ?? "") ?? 0,
    timbre: parseNumber(opts.timbre ?? "") ?? 0,
  });

/** Lignes enregistrées affichées en lecture seule. */
export function LinesTable({ lines, products, showPrices = true }: {
  lines: (SaleLine & { id: string })[];
  products: Product[];
  showPrices?: boolean;
}) {
  const name = (l: SaleLine) => {
    const p = l.product_id ? products.find((x) => x.id === String(l.product_id)) : undefined;
    return p?.name ?? (l.product_id ? `Article ${l.product_id}` : "");
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-stone-500">
          <tr><th className="py-2">Désignation</th><th className="py-2 text-right">Qté</th>
            {showPrices && <><th className="py-2 text-right">P.U. HT</th><th className="py-2 text-right">Montant</th></>}</tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
          {lines.map((l) => (
            <tr key={l.id}>
              <td className="py-2"><div className="font-medium">{name(l) || l.description}</div>{name(l) && l.description && <div className="text-xs text-stone-500">{l.description}</div>}</td>
              <td className="py-2 text-right tabular-nums">{l.qty}</td>
              {showPrices && <>
                <td className="py-2 text-right tabular-nums">{formatDzd(l.unit_price)}{l.discount_pct ? <div className="text-xs text-stone-500">-{l.discount_pct} %</div> : null}</td>
                <td className="py-2 text-right tabular-nums">{formatDzd(lineTotal(l))}</td>
              </>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Onglet « Prix » de Kuvam Patron : bibliothèque des matières avec leur dernier prix et l'historique.

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ScanLine } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { useCollection } from "../data/store";
import { useCostMap } from "../data/sensitive";
import type { MaterialPrice } from "../data/priceLibrary";
import type { Material, Supplier } from "../data/types";
import { matches } from "../domain/business";
import { formatDateFr, formatDzd } from "../domain/dates";
import { Empty, ListCard } from "./MobileShell";
import { PriceScanner } from "./PriceScanner";
import { Alert, Button, Input } from "../components/ui";

export function PriceLibrary({ materials }: { materials: Material[] }) {
  const { role } = useAuth();
  const prices = useCollection<MaterialPrice>("material_prices");
  const suppliers = useCollection<Supplier>("suppliers");
  const costs = useCostMap(true);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const canScan = role === "ADMIN";

  const rows = useMemo(() => {
    const byMat = new Map<string, MaterialPrice[]>();
    for (const p of prices.items) {
      const k = String(p.material_id);
      byMat.set(k, [...(byMat.get(k) ?? []), p]);
    }
    for (const l of byMat.values()) l.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    return materials
      .filter((m) => m.active !== false && (byMat.has(m.id) || costs.has(m.id)))
      .map((m) => {
        const history = byMat.get(m.id) ?? [];
        const price = costs.get(m.id) ?? history[0]?.price;
        const prev = history[1]?.price;
        return { m, history, price: price ?? 0, prev };
      })
      .filter((r) => matches(q, r.m.name, r.m.category))
      .sort((a, b) => a.m.name.localeCompare(b.m.name, "fr"));
  }, [prices.items, materials, costs, q]);

  const supplierNames = useMemo(() => [...new Set([...suppliers.items.map((s) => s.name), ...prices.items.map((p) => p.supplier ?? "")].filter(Boolean))].sort(), [suppliers.items, prices.items]);

  return (
    <>
      {msg && <div className="mb-3"><Alert tone="info">{msg}</Alert></div>}
      {canScan && <Button className="mb-3 w-full py-4 text-base" onClick={() => { setMsg(null); setScan(true); }}><ScanLine className="mr-2 h-5 w-5" aria-hidden />Lire un bon fournisseur</Button>}
      <Input className="mb-3" placeholder="Chercher une matière…" value={q} onChange={(e) => setQ(e.target.value)} />
      {rows.length === 0 ? (
        <Empty>{materials.length === 0 ? "La bibliothèque est vide." : "Aucun prix enregistré."}{canScan && <><br />Photographiez un bon fournisseur pour la remplir.</>}</Empty>
      ) : (
        <ListCard>
          {rows.map(({ m, history, price, prev }) => {
            const delta = prev ? ((price - prev) / prev) * 100 : null;
            return (
              <li key={m.id}>
                <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => setOpen(open === m.id ? null : m.id)}>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{m.name}</div>
                    <div className="text-xs text-stone-500">{history[0] ? `${formatDateFr(history[0].date)}${history[0].supplier ? ` · ${history[0].supplier}` : ""}` : "Prix de la fiche"}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold tabular-nums">{formatDzd(price)}<span className="text-xs font-normal text-stone-500"> / {m.unit || "pièce"}</span></div>
                    {delta != null && Math.abs(delta) >= 0.05 && (
                      <div className={`flex items-center justify-end gap-0.5 text-xs font-medium ${delta > 0 ? "text-red-600" : "text-emerald-700"}`}>
                        {delta > 0 ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />}{Math.abs(delta).toFixed(1)} %
                      </div>
                    )}
                  </div>
                </button>
                {open === m.id && (
                  <ul className="bg-stone-50 px-4 py-2 text-sm dark:bg-stone-950">
                    {history.length === 0 && <li className="py-1 text-xs text-stone-500">Pas d'historique : le prix vient de la fiche matière.</li>}
                    {history.map((h) => (
                      <li key={h.id} className="flex justify-between py-1">
                        <span className="text-stone-600 dark:text-stone-300">{formatDateFr(h.date)}{h.supplier ? ` · ${h.supplier}` : ""}</span>
                        <span className="tabular-nums">{formatDzd(h.price)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ListCard>
      )}
      {scan && <PriceScanner materials={materials} costs={costs} suppliers={supplierNames} onClose={() => setScan(false)} onSaved={(t) => { setScan(false); setMsg(t); }} />}
    </>
  );
}

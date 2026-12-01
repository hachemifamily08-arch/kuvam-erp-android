// Bloc « Fabrication » dans la fiche d'une commande.

import { useState } from "react";
import { Factory, PackageCheck } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { useCollection } from "../../data/store";
import { launchProduction, materialNeeds, planTasks, recordProduction } from "../../data/production";
import type { BomLine, DocLine, Material, Order, ProcessStep, Product, Task } from "../../data/types";
import { Modal } from "../../components/Modal";
import { Alert, Button, Input } from "../../components/ui";
import { parseNumber } from "../../domain/business";
import { hasRole } from "../sales/common";

const LAUNCH_ROLES = ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "LOGISTIQUE"] as const;
const STOCK_ROLES = ["ADMIN", "LOGISTIQUE"] as const;

function ProduceDialog({ order, lines, products, onClose }: { order: Order; lines: DocLine[]; products: Product[]; onClose: () => void }) {
  const { user } = useAuth();
  const bom = useCollection<BomLine>("bom_hardware");
  const materials = useCollection<Material>("materials");
  const productLines = lines.filter((l) => l.product_id);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(productLines.map((l) => [l.id, String(l.qty)])));
  const [consume, setConsume] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const produced = productLines.map((l) => ({ product_id: String(l.product_id), qty: parseNumber(qty[l.id] ?? "") ?? 0 }));
  const needs = new Map<string, number>();
  for (const p of produced) for (const m of materialNeeds(p.product_id, p.qty, bom.items)) needs.set(m.material_id, (needs.get(m.material_id) ?? 0) + m.qty);

  const go = async () => {
    setBusy(true); setError(null);
    try { await recordProduction(order, produced, bom.items, consume, user!.uid); onClose(); }
    catch (e) { setError(authErrorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Entrée en stock de la production" wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={go} disabled={busy || bom.loading}><PackageCheck className="h-4 w-4" aria-hidden />{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <p className="mb-3 text-sm">Quantités fabriquées, ajoutées au stock des produits finis :</p>
      <div className="space-y-2">
        {productLines.map((l) => (
          <div key={l.id} className="flex items-center gap-3 text-sm">
            <span className="flex-1">{products.find((p) => p.id === String(l.product_id))?.name ?? l.description}</span>
            <Input className="w-24 text-right" inputMode="decimal" value={qty[l.id] ?? ""} onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))} aria-label="Quantité fabriquée" />
          </div>
        ))}
      </div>
      <label className="mt-5 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={consume} onChange={(e) => setConsume(e.target.checked)} />
        <span>Sortir du stock les matières consommées (d'après les nomenclatures)</span>
      </label>
      {consume && (
        needs.size === 0
          ? <p className="mt-2 text-xs text-stone-500">Aucune nomenclature : aucune matière ne sera sortie.</p>
          : <ul className="mt-2 space-y-1 text-xs text-stone-600 dark:text-stone-300">
              {[...needs].map(([id, q]) => {
                const m = materials.items.find((x) => x.id === id);
                return <li key={id}>{m?.name ?? `Matière ${id}`} : −{q} {m?.unit ?? ""}{m && Number(m.stock ?? 0) < q ? <span className="text-red-600"> (stock {m.stock ?? 0})</span> : null}</li>;
              })}
            </ul>
      )}
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Modal>
  );
}

export function OrderProduction({ order, lines, products, tasks }: { order: Order; lines: DocLine[]; products: Product[]; tasks: Task[] }) {
  const { role } = useAuth();
  const steps = useCollection<ProcessStep>("process_steps");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [producing, setProducing] = useState(false);
  if (order.status === "Annulée") return null;

  const done = tasks.filter((t) => t.status === "Fait").length;
  const plan = planTasks(order, lines, products, steps.items);
  const launch = async () => {
    setBusy(true); setError(null);
    try { await launchProduction(order, plan.tasks, ["Nouvelle", "Confirmée"].includes(order.status ?? "")); }
    catch (e) { setError(authErrorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="mt-5 border-t border-stone-200 pt-4 text-sm dark:border-stone-800">
      <h3 className="mb-2 font-medium">Fabrication</h3>
      {tasks.length > 0 ? (
        <>
          <div className="mb-1 flex justify-between text-xs text-stone-500"><span>{done} / {tasks.length} étapes terminées</span><span>{Math.round((done / tasks.length) * 100)} %</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700"><div className="h-full bg-emerald-500" style={{ width: `${(done / tasks.length) * 100}%` }} /></div>
          <p className="mt-2 text-xs text-stone-500">Suivi détaillé dans le module Fabrication.</p>
        </>
      ) : (
        <p className="text-stone-500">Fabrication non lancée.</p>
      )}
      {tasks.length === 0 && hasRole(role, LAUNCH_ROLES) && order.status !== "Livrée" && (
        <div className="mt-2">
          {plan.missing.length > 0 && <p className="mb-2 text-xs text-amber-700 dark:text-amber-400">Sans gamme de fabrication : {plan.missing.join(", ")}.</p>}
          <Button variant="secondary" onClick={launch} disabled={busy || steps.loading || plan.tasks.length === 0}>
            <Factory className="h-4 w-4" aria-hidden />Lancer la fabrication ({plan.tasks.length} étapes)
          </Button>
        </div>
      )}
      {order.produced
        ? <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">Production entrée en stock.</p>
        : hasRole(role, STOCK_ROLES) && order.status !== "Livrée" && lines.some((l) => l.product_id) && (
            <Button className="mt-3" variant="secondary" onClick={() => setProducing(true)}><PackageCheck className="h-4 w-4" aria-hidden />Entrer la production en stock</Button>
          )}
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
      {producing && <ProduceDialog order={order} lines={lines} products={products} onClose={() => setProducing(false)} />}
    </div>
  );
}

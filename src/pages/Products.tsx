// Produits : nomenclature (matières par unité) et gamme (étapes par poste avec temps).

import { useState } from "react";
import { api, dzd, hours, type BomRow, type Material, type Me, type Product, type RouteRow, type Workstation } from "../api";
import { useData } from "../useData";
import { Alert, Button, Card, Empty, Field, Input, Loading, Modal, PageTitle, Select } from "../ui";

export function Products({ me }: { me: Me }) {
  const { data, error, reload } = useData<Product[]>("/products");
  const [edit, setEdit] = useState<Partial<Product> | null>(null);
  const admin = me.role === "ADMIN";
  const time = (p: Product, q = 1) => p.routing.reduce((s, r) => s + r.setup_min + r.minutes_per_unit * q, 0);
  return (
    <>
      <PageTitle title="Produits" sub="Pour chaque produit : les matières pour une unité et les étapes de fabrication." action={admin && <Button onClick={() => setEdit({ bom: [], routing: [], finished_stock: 0, price: 0 })}>+ Nouveau produit</Button>} />
      {error && <Alert>{error}</Alert>}
      {!data ? <Loading /> : !data.length ? <Empty>Aucun produit. Créez d'abord vos postes (Postes et horaires) et vos matières.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {data.map((p) => (
            <button key={p.id} onClick={() => admin && setEdit(p)} className="rounded-xl bg-white p-4 text-left ring-1 ring-stone-200 hover:ring-amber-400">
              <div className="flex items-center justify-between"><span className="font-semibold">{p.name}</span><span className="text-sm">{dzd(p.price)}</span></div>
              <div className="text-xs text-stone-500">Stock fini : {p.finished_stock} · {p.bom.length} matière(s) · {p.routing.length} étape(s) · {hours(Math.round(time(p)))} pour 1 unité</div>
              <div className="mt-2 flex flex-wrap gap-1">{p.routing.map((r, i) => <span key={i} className="rounded bg-stone-100 px-2 py-0.5 text-xs">{i + 1}. {r.step_name} ({r.workstation_name})</span>)}</div>
              {(!p.bom.length || !p.routing.length) && <div className="mt-2 text-xs text-red-600">{!p.routing.length ? "Aucune étape : ne peut pas être planifié." : "Aucune matière définie."}</div>}
            </button>
          ))}
        </div>
      )}
      {edit && <ProductForm p={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void reload(); }} />}
    </>
  );
}

function ProductForm({ p, onClose, onSaved }: { p: Partial<Product>; onClose: () => void; onSaved: () => void }) {
  const mats = useData<Material[]>("/materials", 0);
  const stations = useData<Workstation[]>("/workstations", 0);
  const [f, setF] = useState(p);
  const [bom, setBom] = useState<BomRow[]>(p.bom ?? []);
  const [routing, setRouting] = useState<RouteRow[]>(p.routing ?? []);
  const [error, setError] = useState<string | null>(null);
  const upB = (i: number, x: Partial<BomRow>) => setBom(bom.map((b, j) => (j === i ? { ...b, ...x } : b)));
  const upR = (i: number, x: Partial<RouteRow>) => setRouting(routing.map((r, j) => (j === i ? { ...r, ...x } : r)));
  const moveR = (i: number, d: -1 | 1) => { const a = [...routing]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setRouting(a); };
  const save = async () => {
    const body = { ...f, bom, routing };
    try { if (f.id) await api(`/products/${f.id}`, { method: "PUT", body }); else await api("/products", { body }); onSaved(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal title={f.id ? `Produit — ${f.name}` : "Nouveau produit"} onClose={onClose} wide>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nom"><Input value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
          <Field label="Prix de vente (DA)"><Input type="number" value={f.price ?? 0} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
          <Field label="Stock de produits finis"><Input type="number" value={f.finished_stock ?? 0} onChange={(e) => setF({ ...f, finished_stock: Number(e.target.value) })} /></Field>
        </div>
        <Card className="space-y-2">
          <div className="text-sm font-semibold">Matières pour 1 unité</div>
          {bom.map((b, i) => (
            <div key={i} className="grid grid-cols-12 gap-2">
              <Select className="col-span-7" value={b.material_id || ""} onChange={(e) => upB(i, { material_id: Number(e.target.value) })}>
                <option value="">— matière —</option>{mats.data?.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
              </Select>
              <Input className="col-span-3" type="number" step="any" value={b.qty} onChange={(e) => upB(i, { qty: Number(e.target.value) })} aria-label="Quantité" />
              <Button className="col-span-2" variant="ghost" onClick={() => setBom(bom.filter((_, j) => j !== i))}>×</Button>
            </div>
          ))}
          <Button variant="secondary" onClick={() => setBom([...bom, { material_id: 0, qty: 1 }])}>+ Matière</Button>
        </Card>
        <Card className="space-y-2">
          <div className="text-sm font-semibold">Étapes de fabrication (dans l'ordre)</div>
          <div className="hidden grid-cols-12 gap-2 text-xs text-stone-500 sm:grid"><span className="col-span-4">Étape</span><span className="col-span-3">Poste</span><span className="col-span-2">Réglage (min)</span><span className="col-span-2">Min / unité</span></div>
          {routing.map((r, i) => (
            <div key={i} className="grid grid-cols-12 gap-2">
              <Input className="col-span-12 sm:col-span-4" value={r.step_name} placeholder="Découpe CNC" onChange={(e) => upR(i, { step_name: e.target.value })} />
              <Select className="col-span-6 sm:col-span-3" value={r.workstation_id || ""} onChange={(e) => upR(i, { workstation_id: Number(e.target.value) })}>
                <option value="">— poste —</option>{stations.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <Input className="col-span-3 sm:col-span-2" type="number" value={r.setup_min} onChange={(e) => upR(i, { setup_min: Number(e.target.value) })} aria-label="Réglage" />
              <Input className="col-span-3 sm:col-span-2" type="number" step="any" value={r.minutes_per_unit} onChange={(e) => upR(i, { minutes_per_unit: Number(e.target.value) })} aria-label="Minutes par unité" />
              <div className="col-span-12 flex justify-end gap-1 sm:col-span-1"><button onClick={() => moveR(i, -1)} aria-label="Monter">↑</button><button onClick={() => moveR(i, 1)} aria-label="Descendre">↓</button><button onClick={() => setRouting(routing.filter((_, j) => j !== i))} aria-label="Retirer">×</button></div>
            </div>
          ))}
          <Button variant="secondary" onClick={() => setRouting([...routing, { step_name: "", workstation_id: 0, setup_min: 0, minutes_per_unit: 30 }])}>+ Étape</Button>
        </Card>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={save}>Enregistrer</Button></div>
      </div>
    </Modal>
  );
}

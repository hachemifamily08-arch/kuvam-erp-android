import { useState } from "react";
import { api, dzd, type Material, type Me } from "../api";
import { useData } from "../useData";
import { Alert, Button, Empty, Field, Input, Loading, Modal, PageTitle, Select } from "../ui";

export function Materials({ me }: { me: Me }) {
  const { data, error, reload } = useData<Material[]>("/materials");
  const [edit, setEdit] = useState<Partial<Material> | null>(null);
  const [move, setMove] = useState<Material | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const admin = me.role === "ADMIN";
  return (
    <>
      <PageTitle title="Matières" sub="Disponible = stock − réservé pour les commandes planifiées." action={admin && <Button onClick={() => setEdit({ unit: "pièce" })}>+ Nouvelle matière</Button>} />
      {error && <Alert>{error}</Alert>}
      {msg && <div className="mb-3"><Alert tone="info">{msg}</Alert></div>}
      {!data ? <Loading /> : !data.length ? <Empty>Aucune matière. Ajoutez vos panneaux, quincaillerie, peintures…</Empty> : (
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-stone-200">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500"><tr><th className="p-3">Matière</th><th className="p-3 text-right">Stock</th><th className="p-3 text-right">Réservé</th><th className="p-3 text-right">Disponible</th><th className="p-3 text-right">Prix</th><th className="p-3" /></tr></thead>
            <tbody>{data.map((m) => {
              const avail = m.stock - m.reserved; const low = avail < m.min_stock;
              return (
                <tr key={m.id} className="border-t border-stone-100">
                  <td className="p-3"><div className="font-medium">{m.name}</div><div className="text-xs text-stone-500">{m.supplier ?? ""}</div></td>
                  <td className="p-3 text-right">{m.stock} {m.unit}</td><td className="p-3 text-right text-stone-500">{m.reserved || "—"}</td>
                  <td className={`p-3 text-right font-semibold ${avail < 0 ? "text-red-600" : low ? "text-amber-700" : ""}`}>{Math.round(avail * 1000) / 1000}{low && " ⚠"}</td>
                  <td className="p-3 text-right">{dzd(m.cost)}</td>
                  <td className="p-3 text-right whitespace-nowrap">{admin && <><Button variant="secondary" onClick={() => setMove(m)}>Entrée / sortie</Button> <Button variant="ghost" onClick={() => setEdit(m)}>Modifier</Button></>}</td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      )}
      {edit && <MaterialForm m={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void reload(); }} />}
      {move && <StockMove m={move} onClose={() => setMove(null)} onSaved={(r) => { setMove(null); void reload(); if (r.length) setMsg(`Commandes relancées : ${r.map((x) => `${x.number} → ${x.status}`).join(", ")}`); }} />}
    </>
  );
}

function MaterialForm({ m, onClose, onSaved }: { m: Partial<Material>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(m); const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Material) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    try { if (f.id) await api(`/materials/${f.id}`, { method: "PATCH", body: f }); else await api("/materials", { body: f }); onSaved(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal title={f.id ? "Modifier la matière" : "Nouvelle matière"} onClose={onClose}>
      <div className="space-y-3">
        {error && <Alert>{error}</Alert>}
        <Field label="Nom"><Input value={f.name ?? ""} onChange={set("name")} autoFocus placeholder="MDF 18 mm 2800×2070" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Unité"><Input value={f.unit ?? ""} onChange={set("unit")} placeholder="plaque, m², litre, pièce" /></Field>
          {!f.id && <Field label="Stock actuel"><Input type="number" value={f.stock ?? 0} onChange={set("stock")} /></Field>}
          <Field label="Seuil d'alerte"><Input type="number" value={f.min_stock ?? 0} onChange={set("min_stock")} /></Field>
          <Field label="Prix d'achat (DA)"><Input type="number" value={f.cost ?? 0} onChange={set("cost")} /></Field>
        </div>
        <Field label="Fournisseur"><Input value={f.supplier ?? ""} onChange={set("supplier")} /></Field>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={save}>Enregistrer</Button></div>
      </div>
    </Modal>
  );
}

function StockMove({ m, onClose, onSaved }: { m: Material; onClose: () => void; onSaved: (r: { number: string; status: string }[]) => void }) {
  const [qty, setQty] = useState(""); const [reason, setReason] = useState("Réception"); const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const n = Number(qty); const delta = reason === "Réception" ? Math.abs(n) : reason === "Casse" ? -Math.abs(n) : n;
    try { const r = await api<{ replanned: { number: string; status: string }[] }>(`/materials/${m.id}/stock`, { body: { delta, reason } }); onSaved(r.replanned); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal title={`Stock — ${m.name}`} onClose={onClose}>
      <div className="space-y-3">
        {error && <Alert>{error}</Alert>}
        <p className="text-sm">Stock actuel : <strong>{m.stock} {m.unit}</strong></p>
        <Field label="Mouvement"><Select value={reason} onChange={(e) => setReason(e.target.value)}><option>Réception</option><option>Casse</option><option value="Correction">Correction (+ ou −)</option></Select></Field>
        <Field label={`Quantité (${m.unit})`} hint="Une réception relance automatiquement les commandes qui attendaient cette matière."><Input type="number" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></Field>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={save} disabled={!Number(qty)}>Valider</Button></div>
      </div>
    </Modal>
  );
}

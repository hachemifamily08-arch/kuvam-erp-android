import { useState } from "react";
import { api, canWrite, CLIENT_KINDS, dzd, type Client, type Me } from "../api";
import { useData } from "../useData";
import { Alert, Button, Empty, Field, Input, Loading, Modal, PageTitle, Select, Textarea } from "../ui";

export function ClientForm({ client, onClose, onSaved }: { client: Partial<Client> | null; onClose: () => void; onSaved: (id: number) => void }) {
  const [f, setF] = useState<Partial<Client>>(client ?? { kind: "Particulier" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Client) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true); setError(null);
    try {
      if (f.id) { await api(`/clients/${f.id}`, { method: "PATCH", body: f }); onSaved(f.id); }
      else { const r = await api<{ id: number }>("/clients", { body: f }); onSaved(r.id); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal title={f.id ? "Modifier le client" : "Nouveau client"} onClose={onClose}>
      <div className="space-y-3">
        {error && <Alert>{error}</Alert>}
        <Field label="Nom"><Input value={f.name ?? ""} onChange={set("name")} autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><Select value={f.kind} onChange={set("kind")}>{CLIENT_KINDS.map((k) => <option key={k}>{k}</option>)}</Select></Field>
          <Field label="Téléphone"><Input type="tel" value={f.phone ?? ""} onChange={set("phone")} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ville / wilaya"><Input value={f.city ?? ""} onChange={set("city")} /></Field>
          <Field label="E-mail"><Input type="email" value={f.email ?? ""} onChange={set("email")} /></Field>
        </div>
        <Field label="Adresse"><Input value={f.address ?? ""} onChange={set("address")} /></Field>
        <Field label="Notes"><Textarea rows={2} value={f.notes ?? ""} onChange={set("notes")} /></Field>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={save} disabled={busy}>Enregistrer</Button></div>
      </div>
    </Modal>
  );
}

export function Clients({ me }: { me: Me }) {
  const [q, setQ] = useState("");
  const { data, error, reload } = useData<Client[]>(`/clients?q=${encodeURIComponent(q)}`);
  const [edit, setEdit] = useState<Partial<Client> | null>(null);
  return (
    <>
      <PageTitle title="Clients" action={canWrite(me.role) && <Button onClick={() => setEdit({ kind: "Particulier" })}>+ Nouveau client</Button>} />
      <Input placeholder="Rechercher (nom, téléphone, ville)…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-4" />
      {error && <Alert>{error}</Alert>}
      {!data ? <Loading /> : !data.length ? <Empty>Aucun client.</Empty> : (
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-stone-200">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500"><tr><th className="p-3">Nom</th><th className="p-3">Type</th><th className="p-3">Téléphone</th><th className="p-3">Ville</th><th className="p-3 text-right">Commandes</th><th className="p-3 text-right">En cours</th></tr></thead>
            <tbody>{data.map((c) => (
              <tr key={c.id} className="cursor-pointer border-t border-stone-100 hover:bg-amber-50" onClick={() => canWrite(me.role) && setEdit(c)}>
                <td className="p-3 font-medium">{c.name}</td><td className="p-3">{c.kind}</td>
                <td className="p-3">{c.phone ? <a href={`tel:${c.phone}`} onClick={(e) => e.stopPropagation()} className="text-amber-700">{c.phone}</a> : "—"}</td>
                <td className="p-3">{c.city ?? "—"}</td><td className="p-3 text-right">{c.orders_count}</td><td className="p-3 text-right">{dzd(c.open_amount)}</td>
              </tr>))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <ClientForm client={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void reload(); }} />}
    </>
  );
}

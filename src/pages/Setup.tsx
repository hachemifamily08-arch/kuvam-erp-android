// Postes de travail, horaires et jours de fermeture de l'atelier.

import { useEffect, useState } from "react";
import { api, dateFr, type Workstation } from "../api";
import { useData } from "../useData";
import { Alert, Button, Card, Field, Input, PageTitle } from "../ui";

const DAYS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
interface Cal { days: number[]; start: string; end: string; closures: { date: string; label: string | null }[] }

export function Setup() {
  const stations = useData<Workstation[]>("/workstations", 0);
  const calD = useData<Cal>("/calendar", 0);
  const [cal, setCal] = useState<Cal | null>(null);
  const [msg, setMsg] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const [ns, setNs] = useState({ name: "", capacity: 1 });
  const [closure, setClosure] = useState({ date: "", label: "" });
  useEffect(() => { if (calD.data) setCal(calD.data); }, [calD.data]);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setMsg(null); try { await fn(); setMsg({ tone: "info", text: ok }); } catch (e) { setMsg({ tone: "danger", text: (e as Error).message }); } };
  return (
    <>
      <PageTitle title="Postes et horaires" sub="Le planificateur utilise ces informations pour placer les tâches." />
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <Card className="mb-4 space-y-3">
        <h2 className="font-semibold">Postes de travail</h2>
        <p className="text-sm text-stone-500">« En parallèle » = nombre de machines ou de personnes qui peuvent travailler en même temps sur ce poste.</p>
        {stations.data?.map((s) => <StationRow key={s.id} s={s} onSaved={() => { void stations.reload(); setMsg({ tone: "info", text: "Poste enregistré." }); }} onError={(t) => setMsg({ tone: "danger", text: t })} />)}
        <div className="grid grid-cols-12 gap-2 border-t border-stone-100 pt-3">
          <Input className="col-span-7" placeholder="Nouveau poste (ex. CNC, Ponçage, Peinture, Montage, Emballage)" value={ns.name} onChange={(e) => setNs({ ...ns, name: e.target.value })} />
          <Input className="col-span-2" type="number" min={1} value={ns.capacity} onChange={(e) => setNs({ ...ns, capacity: Number(e.target.value) })} aria-label="En parallèle" />
          <Button className="col-span-3" onClick={() => run(async () => { await api("/workstations", { body: { ...ns, position: stations.data?.length ?? 0 } }); setNs({ name: "", capacity: 1 }); await stations.reload(); }, "Poste ajouté.")}>Ajouter</Button>
        </div>
      </Card>
      {cal && (
        <Card className="space-y-3">
          <h2 className="font-semibold">Horaires de l'atelier</h2>
          <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => (
            <label key={i} className={`cursor-pointer rounded-full px-3 py-1 text-sm ring-1 ${cal.days.includes(i) ? "bg-stone-900 text-white ring-stone-900" : "bg-white ring-stone-300"}`}>
              <input type="checkbox" className="sr-only" checked={cal.days.includes(i)} onChange={() => setCal({ ...cal, days: cal.days.includes(i) ? cal.days.filter((x) => x !== i) : [...cal.days, i] })} />{d}
            </label>))}
          </div>
          <div className="grid max-w-sm grid-cols-2 gap-3">
            <Field label="Début"><Input type="time" value={cal.start} onChange={(e) => setCal({ ...cal, start: e.target.value })} /></Field>
            <Field label="Fin"><Input type="time" value={cal.end} onChange={(e) => setCal({ ...cal, end: e.target.value })} /></Field>
          </div>
          <Button onClick={() => run(() => api("/calendar", { method: "PUT", body: cal }), "Horaires enregistrés. Ils s'appliquent aux prochaines planifications.")}>Enregistrer les horaires</Button>
          <h3 className="pt-3 text-sm font-semibold">Jours de fermeture (fêtes, congés)</h3>
          {cal.closures.map((c) => (
            <div key={c.date} className="flex items-center gap-2 text-sm">{dateFr(c.date)} {c.label && `— ${c.label}`}
              <Button variant="ghost" onClick={() => run(async () => { await api(`/closures/${c.date}`, { method: "DELETE" }); await calD.reload(); }, "Supprimé.")}>×</Button></div>))}
          <div className="flex flex-wrap gap-2">
            <Input type="date" className="max-w-44" value={closure.date} onChange={(e) => setClosure({ ...closure, date: e.target.value })} />
            <Input className="max-w-56" placeholder="Aïd, congé…" value={closure.label} onChange={(e) => setClosure({ ...closure, label: e.target.value })} />
            <Button variant="secondary" onClick={() => run(async () => { await api("/closures", { body: closure }); setClosure({ date: "", label: "" }); await calD.reload(); }, "Fermeture ajoutée.")}>Ajouter</Button>
          </div>
        </Card>
      )}
    </>
  );
}

function StationRow({ s, onSaved, onError }: { s: Workstation; onSaved: () => void; onError: (t: string) => void }) {
  const [f, setF] = useState(s);
  const save = async () => { try { await api(`/workstations/${s.id}`, { method: "PATCH", body: { ...f, active: !!f.active } }); onSaved(); } catch (e) { onError((e as Error).message); } };
  return (
    <div className="grid grid-cols-12 items-center gap-2">
      <Input className="col-span-6" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <Input className="col-span-2" type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} aria-label="En parallèle" />
      <label className="col-span-2 flex items-center gap-1 text-sm"><input type="checkbox" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked ? 1 : 0 })} />Actif</label>
      <Button className="col-span-2" variant="secondary" onClick={save}>OK</Button>
    </div>
  );
}

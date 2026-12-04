// Écran d'un poste : la prochaine tâche en grand, boutons Démarrer / Fini.

import { useState } from "react";
import { api, dtFr, hours, type Me, type Task, type Workstation } from "../api";
import { useData } from "../useData";
import { Alert, Button, Card, Empty, Loading, PageTitle, Select } from "../ui";

export function Workshop({ me }: { me: Me }) {
  const stations = useData<Workstation[]>("/workstations", 0);
  const [station, setStation] = useState<number | null>(() => Number(localStorage.getItem("kuvam-poste")) || null);
  const tasks = useData<Task[]>(station ? `/tasks?workstation_id=${station}` : null, 15_000);
  const [msg, setMsg] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const can = me.role === "ADMIN" || me.role === "ATELIER";
  const choose = (id: number) => { setStation(id); try { localStorage.setItem("kuvam-poste", String(id)); } catch { /* ignoré */ } };
  const act = async (t: Task, action: "start" | "done" | "undo") => {
    setBusy(t.id); setMsg(null);
    try { await api(`/tasks/${t.id}/${action}`, { method: "POST" }); await tasks.reload(); setMsg({ tone: "info", text: action === "done" ? "Tâche terminée." : action === "start" ? "Tâche démarrée." : "Annulé." }); }
    catch (e) { setMsg({ tone: "danger", text: (e as Error).message }); } finally { setBusy(null); }
  };
  const todo = (tasks.data ?? []).filter((t) => t.status !== "Faite");
  const done = (tasks.data ?? []).filter((t) => t.status === "Faite");
  const [current, ...next] = todo;
  return (
    <>
      <PageTitle title="Atelier — écran du poste" sub="Choisissez le poste une fois : la tablette s'en souvient." />
      <Select className="mb-4 max-w-sm" value={station ?? ""} onChange={(e) => choose(Number(e.target.value))}>
        <option value="">— choisir le poste —</option>{stations.data?.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </Select>
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {!station ? <Empty>Choisissez un poste.</Empty> : !tasks.data ? <Loading /> : !current ? <Empty>Aucune tâche pour ce poste. 🎉</Empty> : (
        <>
          <Card className="mb-4 border-l-8 border-amber-500">
            <div className="text-xs font-semibold uppercase text-stone-500">{current.status === "En cours" ? `En cours depuis ${dtFr(current.started_at)}` : `Prochaine tâche · prévue ${dtFr(current.planned_start)}`}</div>
            <div className="mt-1 text-2xl font-bold">{current.step_name}</div>
            <div className="text-lg">{current.line_label} × <strong>{current.qty}</strong></div>
            <div className="text-sm text-stone-500">{current.order_number} · {current.client_name} · durée prévue {hours(current.duration_min)}</div>
            {can && (
              <div className="mt-4 flex gap-2">
                {current.status === "Planifiée" && <Button className="flex-1 py-4 text-base" disabled={busy === current.id} onClick={() => act(current, "start")}>▶ Démarrer</Button>}
                <Button className="flex-1 bg-emerald-600 py-4 text-base hover:bg-emerald-700" disabled={busy === current.id} onClick={() => act(current, "done")}>✓ Fini</Button>
              </div>
            )}
          </Card>
          {next.length > 0 && <h2 className="mb-2 text-sm font-semibold uppercase text-stone-500">Ensuite</h2>}
          <div className="space-y-1">{next.map((t) => (
            <div key={t.id} className="rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-stone-200">
              <span className="text-stone-500">{dtFr(t.planned_start)}</span> · <strong>{t.step_name}</strong> — {t.line_label} × {t.qty} <span className="text-stone-500">({t.order_number})</span>
            </div>))}
          </div>
        </>
      )}
      {done.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-sm font-semibold uppercase text-stone-500">Terminées (24 h)</h2>
          <div className="space-y-1">{done.map((t) => (
            <div key={t.id} className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
              <span className="flex-1">✓ {t.step_name} — {t.line_label} × {t.qty} · {t.worker} à {t.done_at?.slice(11, 16)}</span>
              {can && <Button variant="ghost" onClick={() => act(t, "undo")}>Annuler</Button>}
            </div>))}
          </div>
        </>
      )}
    </>
  );
}

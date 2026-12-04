// Planning : charge de chaque poste, jour par jour, avec les tâches dans l'ordre.

import { useMemo, useState } from "react";
import { dtFr, hours, type Task, type Workstation } from "../api";
import { useData } from "../useData";
import { Alert, Badge, Empty, Loading, PageTitle } from "../ui";

export function Planning() {
  const tasks = useData<Task[]>("/tasks");
  const stations = useData<Workstation[]>("/workstations");
  const [station, setStation] = useState<number | null>(null);
  const days = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of tasks.data ?? []) if (t.status !== "Faite" && (!station || t.workstation_id === station)) m.set(t.planned_start.slice(0, 10), [...(m.get(t.planned_start.slice(0, 10)) ?? []), t]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [tasks.data, station]);
  return (
    <>
      <PageTitle title="Planning de l'atelier" sub="Calculé automatiquement à chaque commande confirmée." />
      {(tasks.error || stations.error) && <Alert>{tasks.error ?? stations.error}</Alert>}
      {stations.data && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stations.data.filter((s) => s.active).map((s) => (
            <button key={s.id} onClick={() => setStation(station === s.id ? null : s.id)} className={`rounded-xl p-3 text-left ring-1 ${station === s.id ? "bg-amber-100 ring-amber-500" : "bg-white ring-stone-200"}`}>
              <div className="font-semibold">{s.name}</div>
              <div className="text-xs text-stone-500">Charge : {hours(s.load_min ?? 0)}{s.capacity > 1 ? ` (${s.capacity} en parallèle)` : ""}</div>
              <div className="text-xs text-stone-500">{s.busy_until ? `Occupé jusqu'au ${dtFr(s.busy_until)}` : "Libre"}</div>
            </button>
          ))}
        </div>
      )}
      {!tasks.data ? <Loading /> : !days.length ? <Empty>Aucune tâche planifiée.</Empty> : days.map(([day, list]) => (
        <section key={day} className="mb-4">
          <h2 className="mb-2 text-sm font-semibold uppercase text-stone-500">{new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</h2>
          <div className="space-y-1">
            {list.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-stone-200">
                <span className="w-28 tabular-nums text-stone-500">{t.planned_start.slice(11, 16)} → {t.planned_end.slice(11, 16)}</span>
                <span className="rounded bg-stone-900 px-2 py-0.5 text-xs text-white">{t.workstation_name}{t.lane ? ` #${t.lane + 1}` : ""}</span>
                <span className="font-medium">{t.step_name}</span>
                <span className="text-stone-600">{t.line_label} × {t.qty}</span>
                <span className="text-stone-500">· {t.order_number} ({t.client_name})</span>
                <span className="ml-auto"><Badge status={t.status === "En cours" ? "En fabrication" : "Planifiée"} /></span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

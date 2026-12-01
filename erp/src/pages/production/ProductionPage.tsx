import { useMemo, useState, type FormEvent } from "react";
import { Check, Pencil, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { canSeeCosts } from "../../auth/roles";
import { removeDoc, saveDocConfirmed, useCollection } from "../../data/store";
import { setTaskDate, setTaskStatus, setTaskWorker } from "../../data/production";
import type { ProcessStep, Product, Task, Worker, Workstation } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, Tabs } from "../../components/Modal";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select } from "../../components/ui";
import { parseNumber } from "../../domain/business";
import { formatDateFr, formatDzd, localDate } from "../../domain/dates";
import { dayPlan, isLate, planProgress } from "../../domain/planning";
import { statusTone } from "../../domain/sales";
import { hasRole } from "../sales/common";

const EDIT_ROLES = ["ADMIN", "ATELIER"] as const;
const TASK_ROLES = ["ADMIN", "ATELIER", "LOGISTIQUE", "COMMERCIAL", "VENTE_LIGNE"] as const;

// ---------------- Tâches d'atelier ----------------

function TasksTab({ workers }: { workers: Worker[] }) {
  const { role } = useAuth();
  const tasks = useCollection<Task>("tasks");
  const [filter, setFilter] = useState("à faire");
  const [day, setDay] = useState(localDate());
  const [worker, setWorker] = useState("");
  const [error, setError] = useState<string | null>(null);
  const canWork = hasRole(role, TASK_ROLES);
  const workerName = (id?: number | null) => (id ? workers.find((w) => w.id === String(id))?.name ?? "—" : "");
  const activeWorkers = workers.filter((w) => w.active !== false && w.active !== 0);

  const visible = tasks.items.filter((t) => {
    if (worker && String(t.worker_id ?? "") !== worker) return false;
    if (filter === "à faire") return t.status !== "Fait";
    if (filter === "faites") return t.status === "Fait";
    return true;
  });
  // Regroupement par commande, puis par produit
  const groups = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of visible) {
      const k = String(t.order_id ?? "—");
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0], "fr", { numeric: true }));
  }, [visible]);

  const act = async (t: Task, status: "À faire" | "En cours" | "Fait") => {
    setError(null);
    try { await setTaskStatus(t, status); } catch (e) { setError(authErrorMessage(e)); }
  };

  const assign = async (t: Task, workerId: number | null) => {
    setError(null);
    try { await setTaskWorker(t, workerId); } catch (e) { setError(authErrorMessage(e)); }
  };

  const plan = async (t: Task, date: string) => {
    setError(null);
    try { await setTaskDate(t, date || null); } catch (e) { setError(authErrorMessage(e)); }
  };

  // Planning d'un jour : ce que chaque ouvrier voit sur son téléphone ce jour-là
  const planning = useMemo(() => activeWorkers
    .map((w) => ({ w, list: dayPlan(tasks.items, w.id, day) }))
    .filter((x) => x.list.length > 0 || !worker || x.w.id === worker)
    .filter((x) => !worker || x.w.id === worker), [activeWorkers, tasks.items, day, worker]);
  const unplanned = tasks.items.filter((t) => !t.worker_id && t.status !== "Fait");

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select className="w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrer les tâches">
          <option value="planning">Planning du jour par ouvrier</option><option value="à faire">À faire et en cours</option><option value="faites">Terminées</option><option value="toutes">Toutes</option>
        </Select>
        {filter === "planning" && <Input type="date" className="w-auto" value={day} onChange={(e) => setDay(e.target.value || localDate())} aria-label="Jour du planning" />}
        <Select className="w-auto" value={worker} onChange={(e) => setWorker(e.target.value)} aria-label="Filtrer par employé">
          <option value="">Tous les employés</option>{activeWorkers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
        {filter !== "planning" && <span className="ml-auto text-xs text-stone-500">{visible.length} tâche(s)</span>}
      </div>
      {error && <div className="mb-4"><Alert tone="danger">{error}</Alert></div>}
      {tasks.loading && <p className="text-sm text-stone-500">Chargement…</p>}
      {filter === "planning" && (
        <div className="mb-6 space-y-3">
          <p className="text-sm text-stone-500">Chaque ouvrier voit ce planning sur le téléphone de l'atelier et coche ses tâches en temps réel. Pour planifier, choisissez l'ouvrier et le jour d'une tâche dans la liste « À faire et en cours ».{unplanned.length > 0 && <strong className="ml-1 text-amber-700">{unplanned.length} tâche(s) sans ouvrier.</strong>}</p>
          {planning.map(({ w, list }) => {
            const pr = planProgress(list);
            return (
              <Card key={w.id} className="p-4">
                <div className="mb-2 flex items-center gap-3">
                  <div className="flex-1 font-semibold">{w.name}{w.poste && <span className="ml-2 text-xs font-normal text-stone-500">{w.poste}</span>}</div>
                  <div className="w-32"><div className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"><div className="h-full bg-emerald-500" style={{ width: `${pr.pct}%` }} /></div></div>
                  <span className="text-sm tabular-nums">{pr.done} / {pr.total}</span>
                </div>
                {list.length === 0 ? <p className="text-sm text-stone-500">Rien de prévu le {formatDateFr(day)}.</p> : (
                  <ul className="space-y-1 text-sm">
                    {list.map((t) => (
                      <li key={t.id} className="flex items-center gap-2">
                        <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${t.status === "Fait" ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-400"}`}>{t.status === "Fait" && <Check className="h-3.5 w-3.5" aria-hidden />}</span>
                        <span className={t.status === "Fait" ? "text-stone-500 line-through" : ""}>{t.step_name} — {t.product_name}{t.qty ? ` × ${t.qty}` : ""}</span>
                        <span className="text-xs text-stone-500">{t.order_number}</span>
                        {isLate(t, day) && <Badge tone="danger">reportée du {formatDateFr(t.planned_date!)}</Badge>}
                        {t.status === "Fait" && t.done && <span className="text-xs text-emerald-700">à {t.done.slice(11, 16)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}
      {filter !== "planning" && !tasks.loading && groups.length === 0 && <Card><p className="text-center text-sm text-stone-500">Aucune tâche. Les tâches sont créées depuis une commande (« Lancer la fabrication »).</p></Card>}
      <div className="space-y-4">
        {filter !== "planning" && groups.map(([orderId, list]) => {
          const products = [...new Set(list.map((t) => t.product_name ?? ""))];
          const number = list.find((t) => t.order_number)?.order_number || `Commande #${orderId}`;
          return (
            <Card key={orderId} className="p-0">
              <div className="border-b border-stone-200 px-4 py-2 text-sm font-semibold dark:border-stone-800">{number}</div>
              {products.map((p) => (
                <div key={p} className="px-4 py-3">
                  <div className="mb-2 text-sm font-medium">{p || "Produit"}{list.find((t) => t.product_name === p)?.qty ? <span className="ml-2 text-xs text-stone-500">× {list.find((t) => t.product_name === p)?.qty}</span> : null}</div>
                  <ul className="space-y-2">
                    {list.filter((t) => (t.product_name ?? "") === p).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((t) => (
                      <li key={t.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="w-6 text-right text-xs text-stone-400">{t.position}</span>
                        <span className="min-w-32 flex-1">{t.step_name}</span>
                        <Badge tone={statusTone(t.status)}>{t.status ?? "À faire"}</Badge>
                        {canWork ? (
                          <Select className="w-40 py-1" value={t.worker_id ? String(t.worker_id) : ""} aria-label="Employé"
                            onChange={(e) => assign(t, e.target.value ? Number(e.target.value) : null)}>
                            <option value="">— Employé —</option>{activeWorkers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                          </Select>
                        ) : <span className="text-xs text-stone-500">{workerName(t.worker_id)}</span>}
                        {canWork && t.status !== "Fait" ? (
                          <Input type="date" className="w-36 py-1" value={t.planned_date ?? ""} aria-label="Jour prévu" title="Jour prévu dans le planning de l'ouvrier"
                            onChange={(e) => plan(t, e.target.value)} />
                        ) : t.planned_date ? <span className="text-xs text-stone-500">{formatDateFr(t.planned_date)}</span> : null}
                        {canWork && t.status !== "En cours" && t.status !== "Fait" && <Button variant="secondary" className="px-2 py-1" onClick={() => act(t, "En cours")}><Play className="h-4 w-4" aria-hidden />Démarrer</Button>}
                        {canWork && t.status !== "Fait" && <Button className="px-2 py-1" onClick={() => act(t, "Fait")}><Check className="h-4 w-4" aria-hidden />Terminé</Button>}
                        {canWork && t.status === "Fait" && <Button variant="ghost" className="px-2 py-1" onClick={() => act(t, "À faire")} aria-label="Remettre à faire"><RotateCcw className="h-4 w-4" /></Button>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </Card>
          );
        })}
      </div>
    </>
  );
}

// ---------------- Gammes de fabrication ----------------

function StepForm({ step, productId, nextPosition, workstations, onClose }: {
  step: ProcessStep | null; productId: string; nextPosition: number; workstations: Workstation[]; onClose: () => void;
}) {
  const [d, setD] = useState({
    position: String(step?.position ?? nextPosition), name: step?.name ?? "", minutes: step?.minutes != null ? String(step.minutes) : "",
    workstation_id: step?.workstation_id ? String(step.workstation_id) : "",
  });
  const [error, setError] = useState<string | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (d.name.trim().length < 2) return setError("Nom de l'étape obligatoire.");
    try {
      await saveDocConfirmed("process_steps", step?.id ?? null, {
        product_id: Number(productId), position: parseNumber(d.position) ?? nextPosition, name: d.name,
        minutes: parseNumber(d.minutes) ?? null, workstation_id: d.workstation_id ? Number(d.workstation_id) : null,
      });
      onClose();
    } catch (e2) { setError(authErrorMessage(e2)); }
  };
  return (
    <Modal open onClose={onClose} title={step ? "Modifier l'étape" : "Nouvelle étape"}
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="step-form">Enregistrer</Button></>}>
      <form id="step-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Ordre" htmlFor="st-pos"><Input id="st-pos" inputMode="numeric" value={d.position} onChange={(e) => setD({ ...d, position: e.target.value })} /></Field>
        <Field label="Durée par pièce (min)" htmlFor="st-min"><Input id="st-min" inputMode="decimal" value={d.minutes} onChange={(e) => setD({ ...d, minutes: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Étape" htmlFor="st-name"><Input id="st-name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Découpe, placage de chant, montage…" autoFocus /></Field></div>
        <div className="sm:col-span-2"><Field label="Poste de travail" htmlFor="st-ws">
          <Select id="st-ws" value={d.workstation_id} onChange={(e) => setD({ ...d, workstation_id: e.target.value })}>
            <option value="">—</option>{workstations.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </Field></div>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

function RoutingsTab({ products, workstations, showCost }: { products: Product[]; workstations: Workstation[]; showCost: boolean }) {
  const { role } = useAuth();
  const steps = useCollection<ProcessStep>("process_steps");
  const canEdit = hasRole(role, EDIT_ROLES);
  const sorted = [...products].sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const [productId, setProductId] = useState(sorted[0]?.id ?? "");
  const [editing, setEditing] = useState<ProcessStep | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pid = productId || sorted[0]?.id || "";
  const list = steps.items.filter((s) => String(s.product_id) === pid).sort((a, b) => a.position - b.position);
  const wsById = new Map(workstations.map((w) => [w.id, w]));
  const totalMin = list.reduce((t, s) => t + Number(s.minutes ?? 0), 0);
  const laborCost = list.reduce((t, s) => t + (Number(s.minutes ?? 0) / 60) * Number(wsById.get(String(s.workstation_id))?.hourly_cost ?? 0), 0);
  const count = (id: string) => steps.items.filter((s) => String(s.product_id) === id).length;

  const remove = async (s: ProcessStep) => {
    if (!window.confirm(`Supprimer l'étape « ${s.name} » ?`)) return;
    try { await removeDoc("process_steps", s.id); } catch (e) { setError(authErrorMessage(e)); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select className="w-auto min-w-64" value={pid} onChange={(e) => setProductId(e.target.value)} aria-label="Produit">
          {sorted.map((p) => <option key={p.id} value={p.id}>{p.name} ({count(p.id)} étapes)</option>)}
        </Select>
        {canEdit && pid && <Button variant="secondary" onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden />Ajouter une étape</Button>}
      </div>
      {error && <div className="mb-4"><Alert tone="danger">{error}</Alert></div>}
      <Card className="p-0">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500 dark:bg-stone-800/50">
            <tr><th className="px-4 py-2">#</th><th className="px-4 py-2">Étape</th><th className="px-4 py-2">Poste</th><th className="px-4 py-2 text-right">Durée</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
            {list.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-stone-500">Aucune étape pour ce produit.</td></tr>}
            {list.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2 text-stone-400">{s.position}</td>
                <td className="px-4 py-2 font-medium">{s.name}</td>
                <td className="px-4 py-2">{wsById.get(String(s.workstation_id))?.name ?? "—"}</td>
                <td className="px-4 py-2 text-right">{s.minutes ? `${s.minutes} min` : "—"}</td>
                <td className="px-2 py-2 text-right">
                  {canEdit && <>
                    <button onClick={() => setEditing(s)} className="rounded p-1 text-stone-400 hover:text-stone-800" aria-label="Modifier"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => remove(s)} className="rounded p-1 text-stone-400 hover:text-red-600" aria-label="Supprimer"><Trash2 className="h-4 w-4" /></button>
                  </>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {list.length > 0 && <p className="mt-3 text-sm text-stone-600 dark:text-stone-300">Temps total par pièce : <strong>{totalMin} min</strong>{showCost && laborCost > 0 ? <> · coût main-d'œuvre estimé : <strong>{formatDzd(Math.round(laborCost * 100) / 100)}</strong></> : null}</p>}
      {editing && <StepForm step={editing === "new" ? null : editing} productId={pid} workstations={workstations}
        nextPosition={(list[list.length - 1]?.position ?? 0) + 1} onClose={() => setEditing(null)} />}
    </>
  );
}

// ---------------- Postes de travail ----------------

function WorkstationsTab({ workstations, loading, showCost }: { workstations: Workstation[]; loading: boolean; showCost: boolean }) {
  const { role } = useAuth();
  const canEdit = hasRole(role, EDIT_ROLES);
  const [editing, setEditing] = useState<Workstation | "new" | null>(null);
  const [d, setD] = useState({ name: "", hourly_cost: "" });
  const [error, setError] = useState<string | null>(null);
  const open = (w: Workstation | "new") => {
    setEditing(w); setError(null);
    setD(w === "new" ? { name: "", hourly_cost: "" } : { name: w.name, hourly_cost: w.hourly_cost != null ? String(w.hourly_cost) : "" });
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (d.name.trim().length < 2) return setError("Le nom est obligatoire.");
    try {
      await saveDocConfirmed("workstations", editing === "new" ? null : editing!.id, { name: d.name, ...(showCost ? { hourly_cost: parseNumber(d.hourly_cost) ?? 0 } : {}) });
      setEditing(null);
    } catch (e2) { setError(authErrorMessage(e2)); }
  };
  const columns: Column<Workstation>[] = [
    { key: "name", header: "Poste de travail", value: (w) => w.name, cell: (w) => <span className="font-medium">{w.name}</span> },
    ...(showCost ? [{ key: "cost", header: "Coût horaire", align: "right" as const, value: (w: Workstation) => w.hourly_cost ?? 0, cell: (w: Workstation) => formatDzd(w.hourly_cost) }] : []),
  ];
  return (
    <>
      <DataTable rows={workstations} columns={columns} loading={loading} empty="Aucun poste de travail." onRowClick={canEdit ? open : undefined}
        toolbar={canEdit && <Button variant="secondary" onClick={() => open("new")}><Plus className="h-4 w-4" aria-hidden />Ajouter</Button>} />
      {editing && (
        <Modal open onClose={() => setEditing(null)} title={editing === "new" ? "Nouveau poste de travail" : editing.name}
          footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Annuler</Button><Button type="submit" form="ws-form">Enregistrer</Button></>}>
          <form id="ws-form" onSubmit={save} className="space-y-4" noValidate>
            <Field label="Nom" htmlFor="ws-name"><Input id="ws-name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} autoFocus /></Field>
            {showCost && <Field label="Coût horaire (DA)" htmlFor="ws-cost"><Input id="ws-cost" inputMode="decimal" value={d.hourly_cost} onChange={(e) => setD({ ...d, hourly_cost: e.target.value })} /></Field>}
            {error && <Alert tone="danger">{error}</Alert>}
          </form>
        </Modal>
      )}
    </>
  );
}

export function ProductionPage() {
  const { role } = useAuth();
  const products = useCollection<Product>("products");
  const workstations = useCollection<Workstation>("workstations");
  const workers = useCollection<Worker>("workers");
  const [tab, setTab] = useState<"taches" | "gammes" | "postes">("taches");
  const showCost = canSeeCosts(role);
  return (
    <>
      <PageHeader title="Fabrication" description="Tâches d'atelier, gammes de fabrication et postes de travail" />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "taches", label: "Tâches d'atelier" }, { key: "gammes", label: "Gammes" }, { key: "postes", label: "Postes de travail", count: workstations.items.length }]} />
      {tab === "taches" && <TasksTab workers={workers.items} />}
      {tab === "gammes" && <RoutingsTab products={products.items} workstations={workstations.items} showCost={showCost} />}
      {tab === "postes" && <WorkstationsTab workstations={workstations.items} loading={workstations.loading} showCost={showCost} />}
    </>
  );
}

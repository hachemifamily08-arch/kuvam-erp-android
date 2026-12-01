// Poste atelier (téléphone ou tablette) : l'ouvrier scanne son badge, pointe, voit ses tâches,
// voit uniquement son planning du jour et coche chaque tâche dès qu'elle est finie (visible tout de suite par le patron).

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ClipboardList, LogIn, LogOut, Play, ScanLine, UserRound, X } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { saveDocConfirmed, useCollection } from "../../data/store";
import { setTaskStatus } from "../../data/production";
import { usePartsMap } from "../../data/parts";
import type { Attendance, Product, Task, Worker } from "../../data/types";
import { Scanner } from "../../components/Scanner";
import { Modal } from "../../components/Modal";
import { Alert, Button, Card, PageHeader } from "../../components/ui";
import { localDate, localDateTime } from "../../domain/dates";
import { norm } from "../../domain/business";
import { formatHours, monthSummary } from "../../domain/attendance";
import { dayPlan, isLate, planProgress } from "../../domain/planning";
import { AlertCenter } from "../../apps/AlertCenter";
import { assignmentEvents } from "../../domain/alerts";
import { PartsTable } from "../articles/PartsPanel";

const isActive = (w: Worker) => w.active === undefined || Boolean(Number(w.active));
const IDLE_MS = 90_000;

/** `embedded` : affiché dans l'application Kuvam Atelier (sans le titre de page de l'ERP). */
export function AtelierPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { member } = useAuth();
  const workers = useCollection<Worker>("workers");
  const tasks = useCollection<Task>("tasks");
  const attendance = useCollection<Attendance>("attendance");
  const products = useCollection<Product>("products");
  const parts = usePartsMap();
  const personal = member?.worker_id ? String(member.worker_id) : null; // téléphone personnel d'un ouvrier
  const [workerId, setWorkerId] = useState<string | null>(personal);
  const [message, setMessage] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const [showParts, setShowParts] = useState<Task | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const idle = useRef<number | undefined>(undefined);

  const worker = workers.items.find((w) => w.id === workerId) ?? null;
  const today = localDate();

  // Poste partagé : retour à l'écran de scan après 90 s sans action
  const touch = () => {
    if (personal) return;
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setWorkerId(null), IDLE_MS);
  };
  useEffect(() => () => window.clearTimeout(idle.current), []);
  useEffect(() => { if (workerId) touch(); }, [workerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScan = (code: string) => {
    const c = norm(code);
    const w = workers.items.find((x) => norm(x.code) === c || x.id === code.trim());
    if (!w) return setMessage({ tone: "danger", text: `Badge inconnu : ${code}` });
    if (!isActive(w)) return setMessage({ tone: "danger", text: `${w.name} est marqué inactif.` });
    setMessage(null);
    setWorkerId(w.id);
  };

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key); setMessage(null); touch();
    try { await fn(); if (ok) setMessage({ tone: "info", text: ok }); }
    catch (e) { setMessage({ tone: "danger", text: authErrorMessage(e) }); }
    finally { setBusy(null); }
  };

  const openShift = worker ? attendance.items.find((a) => String(a.worker_id) === worker.id && a.date === today && !a.check_out) : undefined;
  const now = () => localDateTime().slice(11);
  const clockIn = () => run("in", () => saveDocConfirmed("attendance", null, { worker_id: Number(worker!.id), date: today, check_in: now(), check_out: null, source: "atelier" }), `Entrée enregistrée à ${now().slice(0, 5)}.`);
  const clockOut = () => run("out", () => saveDocConfirmed("attendance", openShift!.id, { check_out: now() }), `Sortie enregistrée à ${now().slice(0, 5)}.`);

  const plan = useMemo(() => (worker ? dayPlan(tasks.items, worker.id, today) : []), [tasks.items, worker, today]);
  const progress = planProgress(plan);
  const month = worker ? monthSummary(attendance.items, worker.id, today.slice(0, 7)) : null;

  const partsOf = (t: Task) => {
    const pid = t.product_id ? String(t.product_id) : products.items.find((p) => norm(p.name) === norm(t.product_name))?.id;
    return pid ? parts.map.get(pid) : undefined;
  };

  const alertEvents = useMemo(() => (personal ? assignmentEvents(tasks.items, personal) : []), [tasks.items, personal]);
  const start = (t: Task) => run(t.id, () => setTaskStatus(t, "En cours"), "Tâche démarrée, le patron est prévenu.");

  const toggle = (t: Task) => {
    const done = t.status === "Fait";
    return run(t.id, () => setTaskStatus(t, done ? "À faire" : "Fait"), done ? undefined : "Bravo, tâche cochée.");
  };

  const PlanRow = ({ t }: { t: Task }) => {
    const done = t.status === "Fait";
    return (
      <li className={`flex items-center gap-3 rounded-xl border p-3 ${done ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950" : "border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900"}`}>
        <button onClick={() => toggle(t)} disabled={busy === t.id} aria-pressed={done} aria-label={done ? `Décocher ${t.step_name}` : `Cocher ${t.step_name} comme fait`}
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 transition ${done ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-400 bg-white text-transparent hover:border-emerald-600 dark:bg-stone-800"}`}>
          <Check className="h-7 w-7" strokeWidth={3} aria-hidden />
        </button>
        <div className="min-w-0 flex-1" onClick={() => toggle(t)}>
          <div className={`text-base font-semibold leading-tight ${done ? "text-stone-500 line-through" : ""}`}>{t.step_name}</div>
          <div className="text-sm text-stone-600 dark:text-stone-300">{t.product_name}{t.qty ? <> × <strong>{t.qty}</strong></> : null}</div>
          <div className="text-xs text-stone-500">
            {t.order_number || `Commande #${t.order_id}`}
            {isLate(t, today) && <span className="ml-2 font-semibold text-red-600">prévue le {t.planned_date!.slice(8, 10)}/{t.planned_date!.slice(5, 7)}</span>}
            {t.status === "En cours" && <span className="ml-2 font-semibold text-amber-700 dark:text-amber-400">en cours{t.started ? ` depuis ${t.started.slice(11, 16)}` : ""}</span>}
            {done && t.done && <span className="ml-2 text-emerald-700 dark:text-emerald-400">faite à {t.done.slice(11, 16)}</span>}
          </div>
        </div>
        {t.status === "À faire" && <Button variant="secondary" className="px-3 py-3" disabled={busy === t.id} onClick={() => start(t)} aria-label={`Démarrer ${t.step_name}`}><Play className="h-5 w-5" aria-hidden />Démarrer</Button>}
        {partsOf(t) && <Button variant="ghost" className="px-2 py-3" onClick={() => { touch(); setShowParts(t); }} aria-label="Voir les pièces"><ClipboardList className="h-5 w-5" aria-hidden /></Button>}
      </li>
    );
  };

  if (!worker) {
    return (
      <div className="mx-auto max-w-lg">
        {embedded
          ? <p className="mb-3 text-center text-base font-medium">Scannez votre badge pour pointer et voir vos tâches</p>
          : <PageHeader title="Poste atelier" description="Scannez votre badge pour pointer et voir vos tâches" />}
        <Card>
          <Scanner qrOnly autoStart label="Scanner mon badge" onCode={onScan} />
        </Card>
        {message && <div className="mt-3"><Alert tone={message.tone}>{message.text}</Alert></div>}
        <details className="mt-5">
          <summary className="cursor-pointer text-sm text-stone-500">Pas de badge ? Choisir son nom</summary>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {workers.items.filter(isActive).sort((a, b) => a.name.localeCompare(b.name, "fr")).map((w) => (
              <Button key={w.id} variant="secondary" className="justify-start py-3" onClick={() => setWorkerId(w.id)}><UserRound className="h-4 w-4" aria-hidden />{w.name}</Button>
            ))}
          </div>
        </details>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg" onPointerDown={touch}>
      {personal && <AlertCenter uid={member?.uid ?? ""} events={alertEvents} ready={!tasks.loading} icon="/icon-atelier-192.png" />}
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-lg font-bold text-amber-900">{worker.name.slice(0, 1).toUpperCase()}</div>
        <div className="flex-1">
          <div className="text-xl font-semibold leading-tight">{worker.name}</div>
          <div className="text-xs text-stone-500">{worker.code}{worker.poste ? ` · ${worker.poste}` : ""} · {progress.done} / {progress.total} tâche(s) faite(s) aujourd'hui</div>
        </div>
        {!personal && <Button variant="ghost" onClick={() => { setWorkerId(null); setMessage(null); }} aria-label="Terminer"><X className="h-5 w-5" /></Button>}
      </div>

      <Card className="mb-4 flex items-center justify-between gap-3 p-4">
        <div className="text-sm">{openShift ? <>Présent depuis <strong>{openShift.check_in.slice(0, 5)}</strong></> : "Pas encore pointé aujourd'hui"}</div>
        {openShift
          ? <Button variant="secondary" className="py-3" disabled={!!busy} onClick={clockOut}><LogOut className="h-5 w-5" aria-hidden />Sortie</Button>
          : <Button className="py-3" disabled={!!busy} onClick={clockIn}><LogIn className="h-5 w-5" aria-hidden />Entrée</Button>}
      </Card>


      {message && <div className="mb-4"><Alert tone={message.tone}>{message.text}</Alert></div>}

      <div className="mb-2 flex items-end justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Mon planning du jour</h2>
        <span className="text-sm font-semibold tabular-nums">{progress.done} / {progress.total}</span>
      </div>
      {plan.length > 0 && <div className="mb-3 h-2.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progress.pct}%` }} /></div>}
      {plan.length === 0
        ? <p className="rounded-lg bg-stone-50 p-4 text-center text-sm text-stone-500 dark:bg-stone-800">Rien de prévu pour vous aujourd'hui. Voyez avec le chef d'atelier.</p>
        : <ul className="space-y-2">{plan.map((t) => <PlanRow key={t.id} t={t} />)}</ul>}
      {plan.length > 0 && progress.done === progress.total && <div className="mt-3"><Alert tone="info">Tout est fait pour aujourd'hui. Bravo !</Alert></div>}

      {month && <p className="mt-5 text-center text-xs text-stone-500">Ce mois : {month.days} jour(s) de présence · {formatHours(month.hours)}</p>}

      {!personal && <Button variant="secondary" className="mt-6 w-full py-3" onClick={() => setWorkerId(null)}><ScanLine className="h-5 w-5" aria-hidden />Badge suivant</Button>}

      {showParts && (
        <Modal open onClose={() => setShowParts(null)} title={`Pièces — ${showParts.product_name} × ${showParts.qty ?? 1}`} wide>
          <PartsTable parts={partsOf(showParts)?.parts ?? []} count={Number(showParts.qty ?? 1)} />
        </Modal>
      )}
    </div>
  );
}

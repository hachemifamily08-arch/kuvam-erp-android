import { useMemo, useState, type FormEvent } from "react";
import { effectiveRate, savePay, useBascule, usePayMap } from "../../data/sensitive";
import { LogIn, LogOut, Plus } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { canSeePay, type Role } from "../../auth/roles";
import { newWorkerCode, saveDocConfirmed, useCollection } from "../../data/store";
import type { Attendance, Worker } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, Tabs } from "../../components/Modal";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select } from "../../components/ui";
import { formatDuration, minutesBetween, minutesByWorker, parseNumber } from "../../domain/business";
import { formatDateFr, formatDzd, localDate, localDateTime } from "../../domain/dates";

const PAY_EDITORS: Role[] = ["ADMIN", "COMPTABILITE"];
const isActive = (w: Worker) => w.active === undefined || Boolean(Number(w.active));
const nowTime = () => localDateTime().slice(11);

// ---------------- Pointage du jour ----------------

function ManualEntry({ workers, entry, onClose }: { workers: Worker[]; entry: Attendance | null; onClose: () => void }) {
  const [workerId, setWorkerId] = useState(entry ? String(entry.worker_id) : "");
  const [date, setDate] = useState(entry?.date ?? localDate());
  const [inT, setIn] = useState(entry?.check_in?.slice(0, 5) ?? "08:00");
  const [outT, setOut] = useState(entry?.check_out?.slice(0, 5) ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!workerId) return setError("Choisissez un employé.");
    if (outT && minutesBetween(inT, outT) === null) return setError("L'heure de sortie doit être après l'heure d'entrée.");
    setBusy(true);
    setError(null);
    try {
      // Mêmes champs que l'application de pointage, pour rester compatible.
      await saveDocConfirmed("attendance", entry?.id ?? null, {
        worker_id: Number(workerId), date, check_in: `${inT}:00`, check_out: outT ? `${outT}:00` : null, source: entry?.source ?? "manuel",
      });
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={entry ? "Corriger un pointage" : "Saisie manuelle d'un pointage"}
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="att-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <form id="att-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2"><Field label="Employé" htmlFor="att-w">
          <Select id="att-w" value={workerId} onChange={(e) => setWorkerId(e.target.value)} disabled={!!entry}>
            <option value="">— Choisir —</option>
            {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </Field></div>
        <Field label="Date" htmlFor="att-d"><Input id="att-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div />
        <Field label="Entrée" htmlFor="att-in"><Input id="att-in" type="time" value={inT} onChange={(e) => setIn(e.target.value)} /></Field>
        <Field label="Sortie" htmlFor="att-out" hint="Laisser vide si l'employé est encore là"><Input id="att-out" type="time" value={outT} onChange={(e) => setOut(e.target.value)} /></Field>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

function AttendanceTab({ workers, attendance, role }: { workers: Worker[]; attendance: Attendance[]; role: Role | null }) {
  const [date, setDate] = useState(localDate());
  const [manual, setManual] = useState<Attendance | null | "new">(null);
  const [error, setError] = useState<string | null>(null);
  const canCorrect = !!role && PAY_EDITORS.includes(role);
  const today = localDate();
  const day = attendance.filter((a) => a.date === date).sort((a, b) => a.check_in.localeCompare(b.check_in));
  const totals = minutesByWorker(day);
  const active = workers.filter(isActive).sort((a, b) => a.name.localeCompare(b.name));

  const clockIn = async (w: Worker) => {
    setError(null);
    try {
      await saveDocConfirmed("attendance", null, { worker_id: Number(w.id), date: today, check_in: nowTime(), check_out: null, source: "erp" });
    } catch (e) { setError(authErrorMessage(e)); }
  };
  const clockOut = async (a: Attendance) => {
    setError(null);
    try {
      await saveDocConfirmed("attendance", a.id, { check_out: nowTime() });
    } catch (e) { setError(authErrorMessage(e)); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Jour" htmlFor="att-day"><Input id="att-day" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto" /></Field>
        {date !== today && <Button variant="ghost" onClick={() => setDate(today)}>Aujourd'hui</Button>}
        {canCorrect && <Button variant="secondary" className="ml-auto" onClick={() => setManual("new")}><Plus className="h-4 w-4" aria-hidden />Saisie manuelle</Button>}
      </div>
      {error && <div className="mb-4"><Alert tone="danger">{error}</Alert></div>}
      <div className="grid gap-3 md:grid-cols-2">
        {active.map((w) => {
          const rows = day.filter((a) => String(a.worker_id) === w.id);
          const open = rows.find((a) => !a.check_out);
          return (
            <Card key={w.id} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{w.name}</div>
                  <div className="text-xs text-stone-500">{[w.code, w.poste].filter(Boolean).join(" · ")}</div>
                </div>
                {date === today && (open
                  ? <Button variant="secondary" onClick={() => void clockOut(open)}><LogOut className="h-4 w-4" aria-hidden />Sortie</Button>
                  : <Button onClick={() => void clockIn(w)}><LogIn className="h-4 w-4" aria-hidden />Entrée</Button>)}
              </div>
              {rows.length > 0 ? (
                <ul className="mt-3 space-y-1 text-sm">
                  {rows.map((a) => {
                    const mins = minutesBetween(a.check_in, a.check_out);
                    return (
                      <li key={a.id} className="flex items-center gap-2">
                        <span className="tabular-nums">{a.check_in.slice(0, 5)} → {a.check_out ? a.check_out.slice(0, 5) : <Badge tone="success">présent</Badge>}</span>
                        <span className="text-stone-500">{a.check_out ? formatDuration(mins) : ""}</span>
                        {mins !== null && mins < 5 && <Badge tone="warning">très court</Badge>}
                        <span className="ml-auto text-xs text-stone-400">{a.source === "telephone" ? "téléphone" : a.source}</span>
                        {canCorrect && <button className="text-xs text-amber-700 hover:underline dark:text-amber-400" onClick={() => setManual(a)}>corriger</button>}
                      </li>
                    );
                  })}
                  <li className="pt-1 text-right text-xs text-stone-500">Total : <b>{formatDuration(totals.get(Number(w.id)) ?? 0)}</b></li>
                </ul>
              ) : <p className="mt-3 text-sm text-stone-400">Aucun pointage.</p>}
            </Card>
          );
        })}
        {active.length === 0 && <p className="text-sm text-stone-500">Aucun employé actif.</p>}
      </div>
      {manual && <ManualEntry workers={active} entry={manual === "new" ? null : manual} onClose={() => setManual(null)} />}
    </>
  );
}

// ---------------- Employés ----------------

function WorkerForm({ worker, existingCodes, showPay, payMoved, onClose }: { worker: Worker | null; existingCodes: string[]; showPay: boolean; payMoved: boolean; onClose: () => void }) {
  const [d, setD] = useState({
    name: worker?.name ?? "", poste: worker?.poste ?? "", phone: worker?.phone ?? "",
    code: worker?.code ?? newWorkerCode(existingCodes), daily_rate: worker?.daily_rate != null ? String(worker.daily_rate) : "",
    active: worker ? isActive(worker) : true,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof d, v: string | boolean) => setD((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (d.name.trim().length < 2) return setError("Le nom est obligatoire.");
    if (existingCodes.includes(d.code) && d.code !== worker?.code) return setError("Ce code est déjà utilisé.");
    setBusy(true);
    setError(null);
    try {
      const data: Record<string, unknown> = { name: d.name, poste: d.poste, phone: d.phone, code: d.code, active: d.active ? 1 : 0 };
      // Avant la bascule, le taux reste dans la fiche (lu par l'ancien ERP) ; après, il est rangé à part.
      if (showPay && !payMoved) data.daily_rate = parseNumber(d.daily_rate) ?? 0;
      const id = await saveDocConfirmed("workers", worker?.id ?? null, data);
      if (showPay && payMoved) await savePay(id, parseNumber(d.daily_rate) ?? 0);
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={worker ? `Modifier ${worker.name}` : "Nouvel employé"}
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="worker-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <form id="worker-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2"><Field label="Nom complet" htmlFor="w-name"><Input id="w-name" value={d.name} onChange={(e) => set("name", e.target.value)} autoFocus /></Field></div>
        <Field label="Poste" htmlFor="w-poste" hint="Ex. : assembleur, préparateur, opérateur"><Input id="w-poste" value={d.poste} onChange={(e) => set("poste", e.target.value)} /></Field>
        <Field label="Téléphone" htmlFor="w-phone"><Input id="w-phone" type="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
        <Field label="Code (badge QR)" htmlFor="w-code"><Input id="w-code" value={d.code} onChange={(e) => set("code", e.target.value.toUpperCase())} /></Field>
        {showPay && <Field label="Taux journalier (DA)" htmlFor="w-rate"><Input id="w-rate" inputMode="decimal" value={d.daily_rate} onChange={(e) => set("daily_rate", e.target.value)} /></Field>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.active} onChange={(e) => set("active", e.target.checked)} /> Employé actif</label>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

function WorkersTab({ workers, attendance, role }: { workers: Worker[]; attendance: Attendance[]; role: Role | null }) {
  const [editing, setEditing] = useState<Worker | null | "new">(null);
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const showPay = canSeePay(role);
  const canEdit = !!role && PAY_EDITORS.includes(role);
  const bascule = useBascule();
  const pay = usePayMap(showPay);
  const rateOf = (w: Worker) => Number(effectiveRate(w, pay) ?? 0);

  const summary = useMemo(() => {
    const rows = attendance.filter((a) => a.date.startsWith(month));
    const mins = minutesByWorker(rows);
    const days = new Map<number, Set<string>>();
    for (const a of rows) {
      if (!days.has(a.worker_id)) days.set(a.worker_id, new Set());
      days.get(a.worker_id)!.add(a.date);
    }
    return { mins, days };
  }, [attendance, month]);

  const daysOf = (w: Worker) => summary.days.get(Number(w.id))?.size ?? 0;
  const columns: Column<Worker>[] = [
    { key: "name", header: "Employé", value: (w) => w.name, cell: (w) => <div><div className="font-medium">{w.name}</div>{!isActive(w) && <Badge tone="danger">Inactif</Badge>}</div> },
    { key: "code", header: "Code", value: (w) => w.code, cell: (w) => w.code ?? "—", hideOnMobile: true },
    { key: "poste", header: "Poste", value: (w) => w.poste, cell: (w) => w.poste || "—" },
    { key: "phone", header: "Téléphone", value: (w) => w.phone, cell: (w) => w.phone ? <a href={`tel:${w.phone}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{w.phone}</a> : "—", hideOnMobile: true },
    { key: "days", header: "Jours pointés", align: "right", value: daysOf, cell: (w) => daysOf(w) || "—" },
    { key: "hours", header: "Heures", align: "right", value: (w) => summary.mins.get(Number(w.id)) ?? 0, cell: (w) => formatDuration(summary.mins.get(Number(w.id)) ?? 0), hideOnMobile: true },
    ...(showPay ? [
      { key: "rate", header: "Taux / jour", align: "right" as const, value: rateOf, cell: (w: Worker) => formatDzd(rateOf(w)), hideOnMobile: true },
      { key: "pay", header: "Estimation du mois", align: "right" as const, value: (w: Worker) => daysOf(w) * rateOf(w), cell: (w: Worker) => formatDzd(daysOf(w) * rateOf(w)) },
    ] : []),
  ];

  return (
    <>
      <DataTable exportName="employes" rows={workers} columns={columns} empty="Aucun employé." onRowClick={canEdit ? setEditing : undefined} searchPlaceholder="Nom, code, poste…"
        toolbar={<>
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-auto" aria-label="Mois" />
          <a href="/imprimer/badges" target="_blank" rel="noopener" className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800">Badges QR</a>
          {canEdit && <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden />Nouvel employé</Button>}
        </>} />
      {showPay && <p className="mt-2 text-xs text-stone-500">Estimation = jours pointés × taux journalier, sans primes ni retenues ({formatDateFr(`${month}-01`).slice(3)}).</p>}
      {editing && <WorkerForm worker={editing === "new" ? null : { ...editing, daily_rate: effectiveRate(editing, pay) }} existingCodes={workers.map((w) => w.code ?? "")} showPay={showPay} payMoved={!!bascule.payMoved} onClose={() => setEditing(null)} />}
    </>
  );
}

export function PersonnelPage() {
  const { role } = useAuth();
  const workers = useCollection<Worker>("workers");
  const attendance = useCollection<Attendance>("attendance");
  const [tab, setTab] = useState<"pointage" | "employes">("pointage");

  return (
    <>
      <PageHeader title="Personnel & pointage" description="Présence du jour, employés et heures du mois" />
      {(workers.error || attendance.error) && <div className="mb-4"><Alert tone="danger">{workers.error ?? attendance.error}</Alert></div>}
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "pointage", label: "Pointage" }, { key: "employes", label: "Employés", count: workers.items.length }]} />
      {tab === "pointage" ? <AttendanceTab workers={workers.items} attendance={attendance.items} role={role} /> : <WorkersTab workers={workers.items} attendance={attendance.items} role={role} />}
    </>
  );
}

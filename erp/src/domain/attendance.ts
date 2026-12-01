// Calcul des heures de présence à partir des pointages (heures « HH:MM » ou « HH:MM:SS »).

export interface ShiftLike { worker_id: number | string; date: string; check_in: string; check_out?: string | null }

const minutesOf = (t: string | null | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Durée d'un pointage en heures (0 si la sortie manque ou est avant l'entrée). */
export function shiftHours(s: ShiftLike): number {
  const a = minutesOf(s.check_in);
  const b = minutesOf(s.check_out);
  if (a === null || b === null || b <= a) return 0;
  return (b - a) / 60;
}

/** Jours de présence et heures d'un ouvrier sur un mois (« AAAA-MM »). */
export function monthSummary(rows: ShiftLike[], workerId: string, month: string) {
  const mine = rows.filter((r) => String(r.worker_id) === workerId && (r.date ?? "").startsWith(month));
  const days = new Set(mine.map((r) => r.date));
  const hours = mine.reduce((t, r) => t + shiftHours(r), 0);
  return { days: days.size, hours: Math.round(hours * 10) / 10, open: mine.filter((r) => !r.check_out).length };
}

/** « 7 h 30 » */
export const formatHours = (h: number) => {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return mm ? `${hh} h ${String(mm).padStart(2, "0")}` : `${hh} h`;
};

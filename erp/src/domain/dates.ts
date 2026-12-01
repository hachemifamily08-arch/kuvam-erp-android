// Dates au format de l'ancien système, en heure locale d'Algérie.
// "AAAA-MM-JJ" pour une date, "AAAA-MM-JJ HH:MM:SS" pour un horodatage.

export const TIME_ZONE = "Africa/Algiers";

function parts(d: Date) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return p as Record<"year" | "month" | "day" | "hour" | "minute" | "second", string>;
}

export function localDate(d: Date = new Date()): string {
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day}`;
}

export function localDateTime(d: Date = new Date()): string {
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

export function localYear(d: Date = new Date()): number {
  return Number(parts(d).year);
}

/** Affichage français : 27/11/2026 */
export function formatDateFr(s: string | null | undefined): string {
  if (!s) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

/** Affichage des montants : 169 200 DA */
export function formatDzd(n: number | null | undefined): string {
  const v = typeof n === "number" && isFinite(n) ? n : 0;
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(v)} DA`;
}

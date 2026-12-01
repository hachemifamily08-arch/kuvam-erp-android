import { describe, expect, it } from "vitest";
import { dayPlan, isLate, planProgress } from "../src/domain/planning";

const T = "2026-12-02";
const tasks = [
  { id: "a", worker_id: 1, planned_date: T, status: "À faire", position: 2 },
  { id: "b", worker_id: 1, planned_date: T, status: "Fait", done: `${T} 10:00:00`, position: 1 },
  { id: "c", worker_id: 1, planned_date: "2026-12-01", status: "À faire" },          // reportée
  { id: "d", worker_id: 1, planned_date: "2026-12-03", status: "À faire" },          // demain : pas visible
  { id: "e", worker_id: 1, planned_date: "2026-12-01", status: "Fait", done: "2026-12-01 16:00:00" }, // finie hier
  { id: "f", worker_id: 2, planned_date: T, status: "À faire" },                    // autre ouvrier
  { id: "g", worker_id: 1, planned_date: null, status: "En cours" },                // sans date = aujourd'hui
  { id: "h", worker_id: 1, planned_date: "2026-11-30", status: "Fait", done: `${T} 08:30:00` }, // reportée, finie aujourd'hui
];

describe("planning du jour", () => {
  it("ne garde que le jour, les reports et ce qui a été fini aujourd'hui", () => {
    expect(dayPlan(tasks, "1", T).map((t) => t.id)).toEqual(["c", "g", "a", "h", "b"]);
  });
  it("signale les retards et l'avancement", () => {
    expect(isLate(tasks[2], T)).toBe(true);
    expect(isLate(tasks[0], T)).toBe(false);
    expect(planProgress(dayPlan(tasks, "1", T))).toEqual({ done: 2, total: 5, pct: 40 });
  });
});

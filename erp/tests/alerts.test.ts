import { describe, expect, it } from "vitest";
import { assignmentEvents, freshEvents, progressEvents } from "../src/domain/alerts";
import type { Task, Worker } from "../src/data/types";

const t = (o: Partial<Task>): Task => ({ id: "1", step_name: "Découpe", product_name: "Cadre", qty: 2, order_number: "C-1", worker_id: 7, status: "À faire", ...o });
const workers = [{ id: "7", name: "Karim" } as Worker];

describe("alertes atelier", () => {
  it("prévient l'ouvrier d'une tâche attribuée", () => {
    const e = assignmentEvents([t({ assigned_ts: 100, planned_date: "2026-12-02" }), t({ id: "2", assigned_ts: 100, worker_id: 8 }), t({ id: "3", assigned_ts: 100, status: "Fait" })], "7");
    expect(e).toHaveLength(1);
    expect(e[0].body).toContain("prévue le 02/12");
  });
  it("prévient le patron du démarrage puis de la fin", () => {
    expect(progressEvents([t({ status: "En cours", started_ts: 200 })], workers)[0].title).toBe("Karim a démarré");
    const done = progressEvents([t({ status: "Fait", started_ts: 200, done_ts: 300 })], workers);
    expect(done.map((x) => x.title)).toEqual(["Karim a terminé"]);
  });
  it("ne garde que le plus récent que la dernière lecture", () => {
    const ev = progressEvents([t({ status: "En cours", started_ts: 200 }), t({ id: "2", status: "Fait", done_ts: 400 })], workers);
    expect(freshEvents(ev, 200).map((x) => x.ts)).toEqual([400]);
  });
});

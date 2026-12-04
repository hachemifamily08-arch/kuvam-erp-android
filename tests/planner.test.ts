import { describe, expect, it } from "vitest";
import { decide, earliestSlot, materialNeeds, scheduleOrder, shortages, splitFinished, WorkClock, type Calendar, type Station, type Step } from "../worker/planner";

// Atelier : samedi → jeudi, 8h–16h (480 min/jour). 2026-12-05 est un samedi, 2026-12-11 un vendredi.
const cal: Calendar = { days: [6, 0, 1, 2, 3, 4], start: "08:00", end: "16:00" };
const clock = new WorkClock(cal, "2026-12-05");
const stations: Station[] = [{ id: 1, name: "CNC", capacity: 1 }, { id: 2, name: "Ponçage", capacity: 2 }, { id: 3, name: "Peinture", capacity: 1 }];
const steps: Step[] = [
  { position: 1, step_name: "Découpe CNC", workstation_id: 1, setup_min: 30, minutes_per_unit: 60 },
  { position: 2, step_name: "Ponçage", workstation_id: 2, setup_min: 0, minutes_per_unit: 30 },
  { position: 3, step_name: "Peinture", workstation_id: 3, setup_min: 15, minutes_per_unit: 20 },
];

describe("horloge ouvrée", () => {
  it("convertit dans les deux sens", () => {
    expect(clock.toWork("2026-12-05T08:00")).toBe(0);
    expect(clock.toWork("2026-12-05T10:30")).toBe(150);
    expect(clock.toDate(150)).toBe("2026-12-05T10:30");
    expect(clock.toDate(480)).toBe("2026-12-06T08:00");
    expect(clock.toDate(480, true)).toBe("2026-12-05T16:00");
  });
  it("saute le vendredi et les fermetures", () => {
    // jeudi 10/12 fin de journée → samedi 12/12 (vendredi 11 non travaillé)
    expect(clock.toDate(6 * 480)).toBe("2026-12-12T08:00");
    const c2 = new WorkClock({ ...cal, closures: ["2026-12-06"] }, "2026-12-05");
    expect(c2.toDate(480)).toBe("2026-12-07T08:00");
  });
  it("ramène une heure hors horaires au prochain moment ouvré", () => {
    expect(clock.toWork("2026-12-05T18:00")).toBe(480);
    expect(clock.toWork("2026-12-11T09:00")).toBe(6 * 480); // vendredi
  });
});

describe("créneaux", () => {
  it("utilise un trou assez long, sinon après", () => {
    const busy = [{ workstation_id: 1, lane: 0, start_w: 0, end_w: 60 }, { workstation_id: 1, lane: 0, start_w: 100, end_w: 200 }];
    expect(earliestSlot(busy, stations[0], 0, 40)).toEqual({ lane: 0, start: 60 });
    expect(earliestSlot(busy, stations[0], 0, 50)).toEqual({ lane: 0, start: 200 });
  });
  it("prend le couloir libre d'un poste à capacité 2", () => {
    const busy = [{ workstation_id: 2, lane: 0, start_w: 0, end_w: 300 }];
    expect(earliestSlot(busy, stations[1], 0, 60)).toEqual({ lane: 1, start: 0 });
  });
});

describe("planification d'une commande", () => {
  it("enchaîne les étapes dans l'ordre", () => {
    const r = scheduleOrder([{ order_line_id: 1, product_id: 10, label: "Cadre", qty: 2, steps }], stations, [], clock, 0);
    expect(r.tasks.map((t) => [t.step_name, t.start_w, t.end_w])).toEqual([["Découpe CNC", 0, 150], ["Ponçage", 150, 210], ["Peinture", 210, 265]]);
    expect(r.bottleneck).toBeNull();
    expect(r.end).toBe("2026-12-05T12:25");
  });
  it("signale la CNC occupée et décale la commande", () => {
    const busy = [{ workstation_id: 1, lane: 0, start_w: 0, end_w: 960 }]; // CNC prise deux jours
    const r = scheduleOrder([{ order_line_id: 1, product_id: 10, label: "Cadre", qty: 1, steps }], stations, busy, clock, 0);
    expect(r.tasks[0].start_w).toBe(960);
    expect(r.bottleneck).toMatchObject({ station: "CNC", until: "2026-12-07T08:00", waited_min: 960 });
  });
});

describe("matières et stock", () => {
  const bom = [{ product_id: 10, material_id: 1, qty: 0.5 }, { product_id: 10, material_id: 2, qty: 4 }];
  const mats = [{ id: 1, name: "MDF 18 mm", unit: "plaque", stock: 3, reserved: 2 }, { id: 2, name: "Vis", unit: "pièce", stock: 100, reserved: 0 }];
  it("calcule besoins et manques en tenant compte des réservations", () => {
    const need = materialNeeds([{ product_id: 10, qty: 3 }], bom);
    expect(need.get(1)).toBe(1.5);
    expect(shortages(need, mats)).toEqual([{ material_id: 1, name: "MDF 18 mm", unit: "plaque", needed: 1.5, available: 1, missing: 0.5 }]);
  });
  it("prend d'abord dans le stock de produits finis", () => {
    expect(splitFinished([{ product_id: 10, qty: 5 }], new Map([[10, 2]]))[0]).toMatchObject({ from_stock: 2, to_make: 3 });
  });
  const base = { bom, routings: new Map([[10, steps]]), stations, clock, nowW: 0 };
  it("décide : prête, attente matière, planifiée, en attente", () => {
    const lines = [{ order_line_id: 1, product_id: 10, label: "Cadre", qty: 2 }];
    expect(decide({ ...base, lines, finished: new Map([[10, 5]]), materials: mats, busy: [] }).status).toBe("Prête");
    const m = decide({ ...base, lines, finished: new Map(), materials: [{ ...mats[0], reserved: 3 }, mats[1]], busy: [] });
    expect(m.status).toBe("En attente matière");
    expect(m.note).toContain("MDF 18 mm : manque 1 plaque");
    expect(decide({ ...base, lines, finished: new Map(), materials: mats, busy: [] }).status).toBe("Planifiée");
    const w = decide({ ...base, lines, finished: new Map(), materials: mats, busy: [{ workstation_id: 1, lane: 0, start_w: 0, end_w: 960 }] });
    expect(w.status).toBe("En attente");
    expect(w.note).toContain("CNC occupée jusqu'au 07/12 à 08:00");
  });
  it("refuse un article sans fiche produit", () => {
    expect(() => decide({ ...base, lines: [{ order_line_id: 1, product_id: null, label: "Divers", qty: 1 }], finished: new Map(), materials: mats, busy: [] })).toThrow(/sans fiche produit/);
  });
});

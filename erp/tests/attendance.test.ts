import { describe, expect, it } from "vitest";
import { formatHours, monthSummary, shiftHours } from "../src/domain/attendance";

describe("pointage", () => {
  it("calcule la durée d'un pointage", () => {
    expect(shiftHours({ worker_id: 1, date: "2026-12-01", check_in: "08:00:00", check_out: "17:30:00" })).toBe(9.5);
    expect(shiftHours({ worker_id: 1, date: "2026-12-01", check_in: "08:00", check_out: null })).toBe(0);
    expect(shiftHours({ worker_id: 1, date: "2026-12-01", check_in: "18:00", check_out: "08:00" })).toBe(0);
  });
  it("résume le mois d'un ouvrier", () => {
    const rows = [
      { worker_id: 1, date: "2026-12-01", check_in: "08:00", check_out: "12:00" },
      { worker_id: 1, date: "2026-12-01", check_in: "13:00", check_out: "17:00" },
      { worker_id: 1, date: "2026-12-02", check_in: "08:00", check_out: null },
      { worker_id: 2, date: "2026-12-01", check_in: "08:00", check_out: "17:00" },
      { worker_id: 1, date: "2026-11-30", check_in: "08:00", check_out: "17:00" },
    ];
    expect(monthSummary(rows, "1", "2026-12")).toEqual({ days: 2, hours: 8, open: 1 });
    expect(formatHours(7.5)).toBe("7 h 30");
    expect(formatHours(8)).toBe("8 h");
  });
});

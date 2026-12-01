import { describe, expect, it } from "vitest";
import {
  clientBalance, formatDuration, inventoryGap, matches, minutesBetween, minutesByWorker, parseNumber, signedQty, stockLevel,
} from "../src/domain/business";

describe("stock", () => {
  it("signe les mouvements", () => {
    expect(signedQty("Entrée", 5)).toBe(5);
    expect(signedQty("Sortie", 5)).toBe(-5);
    expect(signedQty("Sortie", -5)).toBe(-5);
    expect(signedQty("Ajustement", -2)).toBe(-2);
  });
  it("calcule l'écart d'inventaire", () => {
    expect(inventoryGap(10, 7)).toBe(-3);
    expect(inventoryGap(4, 4)).toBe(0);
    expect(inventoryGap(0.1, 0.3)).toBe(0.2);
  });
  it("classe le niveau de stock (données réelles du 27/11)", () => {
    expect(stockLevel(10, 2)).toBe("ok"); // tringle 16 mm
    expect(stockLevel(0, 0)).toBe("rupture"); // porte épice barok
    expect(stockLevel(2, 2)).toBe("bas");
    expect(stockLevel(undefined, undefined)).toBe("rupture");
  });
});

describe("pointage", () => {
  it("calcule les durées", () => {
    expect(minutesBetween("14:53:56", "14:55:01")).toBe(1);
    expect(minutesBetween("08:00", "17:30")).toBe(570);
    expect(minutesBetween("14:53:24", null)).toBeNull();
    expect(minutesBetween("17:00", "08:00")).toBeNull();
    expect(formatDuration(570)).toBe("9 h 30");
    expect(formatDuration(4)).toBe("4 min");
  });
  it("cumule par employé", () => {
    const m = minutesByWorker([
      { worker_id: 1, check_in: "08:00", check_out: "12:00" },
      { worker_id: 1, check_in: "13:00", check_out: "17:00" },
      { worker_id: 2, check_in: "08:00", check_out: null },
    ]);
    expect(m.get(1)).toBe(480);
    expect(m.has(2)).toBe(false);
  });
});

describe("clients", () => {
  it("reste à payer : ignore brouillons et factures annulées", () => {
    expect(clientBalance([
      { status: "Émise", total_ttc: 169200 },
      { status: "Payée partiellement", total_ttc: 1000, paid: 400 },
      { status: "Annulée", total_ttc: 5000 },
      { status: "Brouillon", total_ttc: 9000 },
    ])).toBe(169800);
  });
});

describe("saisie", () => {
  it("lit les nombres français", () => {
    expect(parseNumber("1 350,50")).toBe(1350.5);
    expect(parseNumber("")).toBeUndefined();
    expect(parseNumber("abc")).toBeUndefined();
  });
  it("recherche sans accents", () => {
    expect(matches("epice", "Porte épice barok")).toBe(true);
    expect(matches("", "x")).toBe(true);
    expect(matches("zzz", "a", undefined)).toBe(false);
  });
});

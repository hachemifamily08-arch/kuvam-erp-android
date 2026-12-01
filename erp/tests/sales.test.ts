import { describe, expect, it } from "vitest";
import {
  addDays, amountInWords, computeTotals, displayInvoiceStatus, integerToFrench, lineTotal, remaining, statusAfterPayment,
} from "../src/domain/sales";

describe("totaux des documents", () => {
  it("retrouve la facture FA26-B0001 (169 200 DA)", () => {
    const t = computeTotals([
      { product_id: 2000000004, qty: 40, unit_price: 1350 },
      { product_id: 2000000003, qty: 40, unit_price: 1350 },
      { product_id: 2000000001, qty: 36, unit_price: 1700 },
    ], { discount_pct: 0, tva_pct: 0 });
    expect(t.total_ht).toBe(169200);
    expect(t.total_ttc).toBe(169200);
  });

  it("applique remise de ligne, remise globale, TVA et timbre", () => {
    expect(lineTotal({ qty: 3, unit_price: 1000, discount_pct: 10 })).toBe(2700);
    const t = computeTotals([{ qty: 3, unit_price: 1000, discount_pct: 10 }, { qty: 1, unit_price: 300 }], { discount_pct: 5, tva_pct: 19, timbre: 30 });
    expect(t.gross).toBe(3000);
    expect(t.discount).toBe(150);
    expect(t.total_ht).toBe(2850);
    expect(t.tva).toBe(541.5);
    expect(t.total_ttc).toBe(3421.5);
  });

  it("ignore les valeurs invalides", () => {
    const t = computeTotals([{ qty: Number.NaN, unit_price: 10 }], { discount_pct: 150, tva_pct: -5 });
    expect(t.total_ttc).toBe(0);
  });
});

describe("paiements", () => {
  it("calcule le statut après paiement", () => {
    expect(statusAfterPayment(1000, 0)).toBe("Émise");
    expect(statusAfterPayment(1000, 400)).toBe("Payée partiellement");
    expect(statusAfterPayment(1000, 1000)).toBe("Payée");
    expect(statusAfterPayment(1000.1, 1000.1)).toBe("Payée");
    expect(remaining({ total_ttc: 1000, paid: 1200 })).toBe(0);
  });

  it("signale les factures en retard", () => {
    expect(displayInvoiceStatus({ status: "Émise", due_date: "2026-11-01", total_ttc: 100 }, "2026-11-29")).toBe("En retard");
    expect(displayInvoiceStatus({ status: "Payée", due_date: "2026-11-01", total_ttc: 100, paid: 100 }, "2026-11-29")).toBe("Payée");
    expect(displayInvoiceStatus({ status: "Émise", due_date: "2026-12-31", total_ttc: 100 }, "2026-11-29")).toBe("Émise");
  });

  it("ajoute des jours à une date", () => {
    expect(addDays("2026-11-29", 30)).toBe("2026-12-29");
    expect(addDays("2026-12-15", 30)).toBe("2027-01-14");
  });
});

describe("montant en lettres", () => {
  it.each([
    [0, "zéro"], [1, "un"], [21, "vingt et un"], [71, "soixante et onze"], [80, "quatre-vingts"], [81, "quatre-vingt-un"],
    [99, "quatre-vingt-dix-neuf"], [100, "cent"], [200, "deux cents"], [201, "deux cent un"], [1000, "mille"],
    [2000, "deux mille"], [200000, "deux cent mille"], [169200, "cent soixante-neuf mille deux cents"],
    [1000000, "un million"], [2500000, "deux millions cinq cent mille"],
  ])("%i", (n, s) => expect(integerToFrench(n)).toBe(s));

  it("écrit dinars et centimes", () => {
    expect(amountInWords(169200)).toBe("Cent soixante-neuf mille deux cents dinars algériens");
    expect(amountInWords(1)).toBe("Un dinar algérien");
    expect(amountInWords(3421.5)).toBe("Trois mille quatre cent vingt et un dinars algériens et cinquante centimes");
  });
});

import { describe, expect, it } from "vitest";
import { deviceLetter, makeDocNumber, makeId, maxCounterFor, parseDocNumber, parseId, seqKey } from "../src/domain/ids";

describe("identifiants compatibles avec l'ancien système", () => {
  it("reproduit les identifiants existants de Firestore", () => {
    // attendance/3000000007 : 7e document du téléphone (poste 3)
    expect(makeId(3, 7)).toBe("3000000007");
    // products/2000000004 : poste 2
    expect(makeId(2, 4)).toBe("2000000004");
    expect(parseId("3000000007")).toEqual({ deviceNo: 3, counter: 7 });
    expect(parseId("1")).toBeNull();
  });

  it("donne les mêmes lettres que la collection devices", () => {
    expect(deviceLetter(1)).toBe("A");
    expect(deviceLetter(2)).toBe("B");
    expect(deviceLetter(3)).toBe("C");
    expect(deviceLetter(26)).toBe("Z");
    expect(deviceLetter(27)).toBe("AA");
    expect(() => deviceLetter(0)).toThrow();
  });

  it("reproduit les numéros de documents existants", () => {
    expect(makeDocNumber("facture", 2026, "B", 1)).toBe("FA26-B0001");
    expect(makeDocNumber("commande", 2026, "B", 1)).toBe("CM26-B0001");
    expect(seqKey("devis", 2027)).toBe("DV27");
    expect(parseDocNumber("FA26-B0001")).toEqual({ prefix: "FA", year2: 26, letter: "B", seq: 1 });
    expect(parseDocNumber("FA-IMPORT-1")).toBeNull();
  });

  it("refuse les compteurs invalides", () => {
    expect(() => makeId(1, 0)).toThrow();
    expect(() => makeId(1, 1_000_000_000)).toThrow();
    expect(() => makeDocNumber("facture", 2026, "A", 0)).toThrow();
  });

  it("retrouve le plus grand compteur d'un poste", () => {
    expect(maxCounterFor(3, ["3000000001", "3000000007", "2000000009", "x"])).toBe(7);
    expect(maxCounterFor(4, ["3000000001"])).toBe(0);
  });
});

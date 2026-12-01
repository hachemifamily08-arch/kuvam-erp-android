import { describe, expect, it } from "vitest";
import { bestMatch, findDate, guessUnit, parseReceipt, similarity } from "../src/domain/receipt";

const BON = `
SARL BOIS ET DERIVES BLIDA
Bon de livraison N° BL-2412/087
Date : 28/11/2026
Désignation   Qté   P.U   Montant
1 MDF 18mm 2.80x2.07 plaque   5   4 200,00   21 000,00
2 Colle blanche PVA 5kg   2   1850,00   3700,00
3 Chant PVC blanc 22mm ml   100   35   3500
Vis 4x40 boite   10   450,00
TOTAL HT 28 200,00
TVA 19% 5 358,00
`;

describe("parseReceipt", () => {
  const r = parseReceipt(BON);
  it("lit fournisseur, date et référence", () => {
    expect(r.supplier).toContain("BOIS");
    expect(r.date).toBe("2026-11-28");
    expect(r.reference).toBe("BL-2412/087");
  });
  it("ignore les lignes de totaux et d'en-tête", () => {
    expect(r.lines).toHaveLength(4);
    expect(r.lines.every((l) => !/total|tva/i.test(l.description))).toBe(true);
  });
  it("regroupe les milliers (4 200,00) grâce au total", () => {
    const mdf = r.lines[0];
    expect(mdf).toMatchObject({ qty: 5, unit_price: 4200, total: 21000, confidence: "ok", unit: "plaque" });
    expect(mdf.description).toMatch(/^MDF 18mm/);
  });
  it("prix sans espace et unités", () => {
    expect(r.lines[1]).toMatchObject({ qty: 2, unit_price: 1850, confidence: "ok" });
    expect(r.lines[2]).toMatchObject({ qty: 100, unit_price: 35, unit: "ml", confidence: "ok" });
  });
  it("ligne sans total : à vérifier", () => {
    expect(r.lines[3]).toMatchObject({ qty: 10, unit_price: 450, confidence: "bas" });
  });
  it("corrige O/l dans les nombres", () => {
    const x = parseReceipt("Vernis mat 5L 2 l2OO,OO 24OO,OO");
    expect(x.lines[0]).toMatchObject({ qty: 2, unit_price: 1200, total: 2400 });
  });
  it("texte vide", () => {
    expect(parseReceipt("").lines).toEqual([]);
  });
});

describe("outils", () => {
  it("findDate", () => {
    expect(findDate("le 5-3-26")).toBe("2026-03-05");
    expect(findDate("32/13/2026")).toBeNull();
  });
  it("guessUnit", () => {
    expect(guessUnit("Cornière alu 3 ml")).toBe("ml");
    expect(guessUnit("rien")).toBe("pièce");
  });
  it("rapprochement avec la bibliothèque", () => {
    const lib = [{ id: "1", name: "MDF 18 mm" }, { id: "2", name: "MDF 10 mm" }, { id: "3", name: "Colle blanche" }];
    expect(bestMatch("MDF 18mm 2.80x2.07 plaque", lib)?.item.id).toBe("1");
    expect(bestMatch("Colle blanche PVA 5kg", lib)?.item.id).toBe("3");
    expect(bestMatch("Charnière inox", lib)).toBeNull();
    expect(similarity("MDF 18", "mdf 18")).toBe(1);
  });
});

describe("totaux collés par l'OCR", () => {
  it("ignore TOTALHT et TVA19%", () => {
    const r = parseReceipt("Vis 4x40 boite 10 450,00 4500,00\nTOTALHT 32 700,00\nTVA19% 6213,00");
    expect(r.lines).toHaveLength(1);
  });
});

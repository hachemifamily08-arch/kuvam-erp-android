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

describe("ticket de caisse avec colonnes Fard / PCS / P.U", () => {
  const t = `MENA WOOD
Type VENTE COMPTOIR
Date mardi 01 décembre 2026
Designation Fard PCS P.U
Q MDF MEL SONOMA
17*1220*2440MM-2F 3 1 4 300,00
Q MDF BLANC 17*1220*2440- 1 1 3 800,00
1FMM
Total TTC à payer: 16 700,00
Reçus: 16 700,00`;
  const r = parseReceipt(t);
  it("réunit les désignations sur deux lignes et lit le prix unitaire", () => {
    expect(r.lines).toHaveLength(2);
    expect(r.lines[0]).toMatchObject({ qty: 3, unit_price: 4300 });
    expect(r.lines[0].description).toMatch(/^Q MDF MEL SONOMA 17\*1220\*2440MM-2F/);
    expect(r.lines[1]).toMatchObject({ qty: 1, unit_price: 3800 });
    expect(r.lines[1].description).toMatch(/BLANC.*1FMM/);
  });
  it("se contrôle avec le total du ticket", () => {
    expect(r.total).toBe(16700);
    expect(r.consistent).toBe(true);
  });
  it("écarte le bruit de l'OCR", () => {
    expect(parseReceipt("7 ‘ ; O: cou CutS I Locé J Ce IN ex © 3 4 300,00").lines).toHaveLength(0);
  });
});

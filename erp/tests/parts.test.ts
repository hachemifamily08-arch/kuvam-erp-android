import { describe, expect, it } from "vitest";
import { guessField, parseCsv, parseEdgeSummary, readPartsFile, rowsToParts, sheetsNeeded, summarize } from "../src/domain/parts";

const POLYBOARD_CSV = `Liste de débit;Armoire 2 portes
;
Désignation;Matériau;Longueur;Largeur;Épaisseur;Quantité;Chant L1;Chant L2;Chant W1;Chant W2
Côté;Mélaminé blanc 18;2000;580;18;2;PVC blanc 1mm;;;
Dessus;Mélaminé blanc 18;964;580;18;1;PVC blanc 1mm;;;
Porte;Mélaminé chêne 18;1996;497;18;2;ABS chêne;ABS chêne;ABS chêne;ABS chêne
Fond;HDF 3;1990;975;3;1;;;;
Total;;;;;6;;;;`;

describe("lecture CSV", () => {
  it("reconnaît les colonnes", () => {
    expect(guessField("Longueur (mm)")).toBe("length");
    expect(guessField("Qté")).toBe("qty");
    expect(guessField("Epaisseur")).toBe("thickness");
    expect(guessField("Matériau")).toBe("material");
    expect(guessField("Chant L1")).toBe("edgeL1");
  });

  it("gère guillemets et séparateurs", () => {
    expect(parseCsv('a,b\n"x, y",2')).toEqual([["a", "b"], ["x, y", "2"]]);
    expect(parseCsv("a;b\n1,5;2")).toEqual([["a", "b"], ["1,5", "2"]]);
  });

  it("lit une liste de débit type Polyboard", () => {
    const f = readPartsFile("armoire.csv", POLYBOARD_CSV);
    const parts = rowsToParts(f.rows, f.mapping, f.unit);
    expect(f.unit).toBe("mm");
    expect(parts).toHaveLength(4); // la ligne Total est ignorée
    expect(parts[0]).toMatchObject({ name: "Côté", length: 2000, width: 580, thickness: 18, qty: 2, edgesL: 1, edgesW: 0, edgeMaterial: "PVC blanc 1mm" });
    expect(parts[2]).toMatchObject({ edgesL: 2, edgesW: 2 });
    const s = summarize(parts, 3);
    expect(s.pieces).toBe(18);
    const blanc = s.materials.find((m) => m.material === "Mélaminé blanc 18")!;
    expect(blanc.area).toBeCloseTo((2000 * 580 * 2 + 964 * 580) / 1e6 * 3, 3);
    // chants : 2×2000 + 964 + porte 2×(2×1996 + 2×497)
    expect(s.edge).toBeCloseTo(((2 * 2000 + 964) + 2 * (2 * 1996 + 2 * 497)) * 3 / 1000, 2);
  });

  it("détecte les centimètres", () => {
    const f = readPartsFile("p.csv", "Nom,Long,Larg,Qte\nA,60,40,2\nB,120,35,1");
    expect(f.unit).toBe("cm");
    expect(rowsToParts(f.rows, f.mapping, f.unit)[0]).toMatchObject({ length: 600, width: 400, qty: 2 });
  });
});

describe("lecture XML", () => {
  it("lit des pièces en attributs", () => {
    const xml = `<?xml version="1.0"?><Project><Cabinet name="Meuble TV"><Panel Name="Côté" Length="450" Width="400" Thickness="18" Quantity="2" Material="MDF 18"/>
      <Panel Name="Dessus" Length="1600" Width="400" Thickness="18" Quantity="1" Material="MDF 18"/></Cabinet></Project>`;
    const f = readPartsFile("meuble.xml", xml);
    const parts = rowsToParts(f.rows, f.mapping, f.unit);
    expect(parts).toHaveLength(2);
    expect(parts[1]).toMatchObject({ name: "Dessus", length: 1600, width: 400, qty: 1, material: "MDF 18" });
  });

  it("lit des pièces en éléments enfants", () => {
    const xml = `<Parts><Part><Designation>Tablette &amp; support</Designation><Longueur>762</Longueur><Largeur>350</Largeur><Quantite>3</Quantite><Materiau>Chêne</Materiau></Part>
      <Part><Designation>Fond</Designation><Longueur>780</Longueur><Largeur>700</Largeur><Quantite>1</Quantite></Part></Parts>`;
    const f = readPartsFile("x.xml", xml);
    const parts = rowsToParts(f.rows, f.mapping, f.unit);
    expect(parts[0]).toMatchObject({ name: "Tablette & support", length: 762, width: 350, qty: 3, material: "Chêne" });
  });
});

describe("chants et panneaux", () => {
  it.each([
    ["2L 1W", { l: 2, w: 1 }], ["L1 L2 W1", { l: 2, w: 1 }], ["1/1/0/0", { l: 2, w: 0 }], ["3", { l: 2, w: 1 }], ["", { l: 0, w: 0 }], ["tous", { l: 2, w: 2 }],
  ])("%s", (v, r) => expect(parseEdgeSummary(v)).toEqual(r));

  it("estime le nombre de panneaux", () => {
    expect(sheetsNeeded(5.07, 2800, 2070, 85)).toBeCloseTo(5.07 / (5.796 * 0.85), 2);
    expect(sheetsNeeded(1, 0, 0)).toBe(0);
  });
});

import { toCsv } from "../src/domain/csv";
describe("export CSV", () => {
  it("produit un CSV pour Excel français", () => {
    expect(toCsv(["Nom", "Montant"], [["a;b", 1234.5], ['dit "oui"', null]])).toBe('﻿Nom;Montant\r\n"a;b";1234,5\r\n"dit ""oui""";');
  });
});

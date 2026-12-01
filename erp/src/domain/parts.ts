// Lecture des listes de pièces d'un meuble (fichiers CSV ou XML exportés par un logiciel
// de conception : Polyboard, Kuvam Board, SketchUp/OpenCutList, Excel…) et calculs de débit.
// Sans dépendance au navigateur : testé automatiquement.

export interface Part {
  name: string;
  length: number; // mm
  width: number; // mm
  thickness: number; // mm (0 si inconnu)
  qty: number;
  material: string;
  /** Chants : côtés longs (0-2) et côtés courts (0-2) plaqués. */
  edgesL: number;
  edgesW: number;
  edgeMaterial: string;
  grain: string;
  note: string;
}

export type PartField = "name" | "length" | "width" | "thickness" | "qty" | "material" | "grain" | "note" | "edge" | "edgeL1" | "edgeL2" | "edgeW1" | "edgeW2" | "edgeMaterial";

export const FIELD_LABELS: Record<PartField, string> = {
  name: "Désignation", length: "Longueur", width: "Largeur", thickness: "Épaisseur", qty: "Quantité",
  material: "Matériau", grain: "Fil / sens", note: "Remarque", edge: "Chants (résumé)",
  edgeL1: "Chant long 1", edgeL2: "Chant long 2", edgeW1: "Chant court 1", edgeW2: "Chant court 2", edgeMaterial: "Matière du chant",
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Noms de colonnes reconnus (après normalisation). */
const SYNONYMS: [PartField, string[]][] = [
  ["edgeL1", ["chant l1", "chant long 1", "chant longueur 1", "edge l1", "edge length 1", "l1", "chant 1", "edge 1", "chant avant", "front edge"]],
  ["edgeL2", ["chant l2", "chant long 2", "chant longueur 2", "edge l2", "edge length 2", "l2", "chant 2", "edge 2", "chant arriere", "back edge"]],
  ["edgeW1", ["chant w1", "chant l3", "chant court 1", "chant largeur 1", "edge w1", "edge width 1", "w1", "chant 3", "edge 3", "chant gauche", "left edge"]],
  ["edgeW2", ["chant w2", "chant l4", "chant court 2", "chant largeur 2", "edge w2", "edge width 2", "w2", "chant 4", "edge 4", "chant droit", "right edge"]],
  ["edgeMaterial", ["matiere chant", "materiau chant", "type chant", "edge material", "edgeband", "edge banding material", "bande de chant"]],
  ["name", ["designation", "nom", "piece", "nom piece", "name", "part", "part name", "libelle", "description", "element", "composant", "reference piece", "label"]],
  ["length", ["longueur", "long", "length", "lg", "l", "longueur mm", "length mm", "dim 1", "dim1", "x", "longueur finie", "longueur de coupe", "cutting length"]],
  ["width", ["largeur", "larg", "width", "w", "lr", "largeur mm", "width mm", "dim 2", "dim2", "y", "largeur finie", "largeur de coupe", "cutting width"]],
  ["thickness", ["epaisseur", "ep", "thickness", "thick", "t", "e", "epaisseur mm", "thickness mm", "dim 3", "dim3", "z", "h"]],
  ["qty", ["quantite", "qte", "qty", "quantity", "nb", "nombre", "q", "count", "nbre", "qte totale", "total"]],
  ["material", ["materiau", "matiere", "material", "panneau", "panel", "decor", "board", "materiel", "materiaux", "texture", "couleur panneau"]],
  ["grain", ["fil", "grain", "sens", "sens du fil", "veinage", "rotation"]],
  ["edge", ["chant", "chants", "edge", "edges", "edging", "edge banding", "placage", "bandes"]],
  ["note", ["remarque", "note", "notes", "commentaire", "comment", "info", "usinage", "observation"]],
];

/** Devine le champ d'une colonne à partir de son titre. */
export function guessField(header: string): PartField | null {
  const h = norm(header);
  if (!h) return null;
  for (const [field, list] of SYNONYMS) if (list.includes(h)) return field;
  // correspondance partielle (« Longueur (mm) », « Qté pièces »…)
  for (const [field, list] of SYNONYMS) {
    if (list.some((s) => s.length > 2 && (h.startsWith(s + " ") || h === s))) return field;
  }
  if (/chant|edge/.test(h)) return "edge";
  if (/^long/.test(h)) return "length";
  if (/^larg|^width/.test(h)) return "width";
  if (/^ep|epaiss|thick/.test(h)) return "thickness";
  if (/^q(te|ty|uant)/.test(h)) return "qty";
  if (/mat(ier|eri)/.test(h)) return "material";
  return null;
}

export function autoMapping(headers: string[]): Record<number, PartField | null> {
  const used = new Set<PartField>();
  const out: Record<number, PartField | null> = {};
  headers.forEach((h, i) => {
    const f = guessField(h);
    if (f && (!used.has(f) || f === "edge")) { out[i] = f; used.add(f); } else out[i] = null;
  });
  return out;
}

// ---------------- CSV ----------------

/** Découpe un CSV (séparateur ; , ou tabulation détecté, guillemets gérés). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLines = clean.split(/\r?\n/).slice(0, 5).join("\n");
  const counts = [";", "\t", ","].map((d) => [d, (firstLines.match(new RegExp(d === "\t" ? "\t" : `\\${d}`, "g")) ?? []).length] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts[0][0] : ";";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows.map((r) => r.map((x) => x.trim()));
}

/** Trouve la ligne d'en-tête (la première qui contient au moins 2 colonnes reconnues). */
export function findHeaderRow(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const n = rows[i].filter((h) => guessField(h) && guessField(h) !== "note").length;
    if (n >= 2) return i;
  }
  return 0;
}

export function num(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const s = String(v ?? "").replace(/\s/g, "").replace(/mm$/i, "").replace(",", ".");
  const m = /-?\d+(\.\d+)?/.exec(s);
  return m ? Number(m[0]) : 0;
}

/** Un chant est présent si la cellule n'est pas vide, « 0 », « non », « - »… */
function hasEdge(v: string | undefined): boolean {
  const s = norm(v ?? "");
  return !!s && !["0", "non", "no", "false", "aucun", "none", "sans", "x 0"].includes(s);
}

/** Résumé des chants dans une seule colonne : « 2L 1W », « L1 L2 W1 », « 1/1/0/0 », « 3 »… */
export function parseEdgeSummary(v: string): { l: number; w: number } {
  const s = norm(v).replace(/\s+/g, " ");
  if (!s || s === "0" || s === "non" || s === "aucun") return { l: 0, w: 0 };
  if (/^[01]([\s/|;x-]*[01]){3}$/.test(v.trim())) {
    const d = v.match(/[01]/g)!.map(Number);
    return { l: d[0] + d[1], w: d[2] + d[3] };
  }
  let l = 0, w = 0;
  const lm = /\b(\d)\s*(l|long)\b/.exec(s); if (lm) l = Number(lm[1]);
  const wm = /\b(\d)\s*(w|c|court|larg)\b/.exec(s); if (wm) w = Number(wm[1]);
  if (lm || wm) return { l: Math.min(l, 2), w: Math.min(w, 2) };
  const tokens = s.split(" ");
  l = tokens.filter((t) => /^l[12]$/.test(t)).length;
  w = tokens.filter((t) => /^(w|c)[12]$/.test(t) || /^l[34]$/.test(t)).length;
  if (l || w) return { l, w };
  if (/^[0-4]$/.test(s)) { const n = Number(s); return { l: Math.min(n, 2), w: Math.max(n - 2, 0) }; }
  if (/tous|all|4 cotes|pourtour/.test(s)) return { l: 2, w: 2 };
  return { l: 0, w: 0 };
}

export type Unit = "mm" | "cm" | "m";
const factor = (u: Unit) => (u === "m" ? 1000 : u === "cm" ? 10 : 1);

/** Unité probable d'après les longueurs lues. */
export function guessUnit(lengths: number[]): Unit {
  const max = Math.max(0, ...lengths.filter((x) => x > 0));
  if (max > 0 && max <= 6) return "m";
  if (max > 6 && max <= 300 && lengths.every((x) => x === 0 || x < 300)) return "cm";
  return "mm";
}

/** Transforme des lignes de tableau en pièces, selon la correspondance des colonnes. */
export function rowsToParts(rows: string[][], mapping: Record<number, PartField | null>, unit: Unit = "mm"): Part[] {
  const f = factor(unit);
  const col = (field: PartField) => Object.entries(mapping).filter(([, v]) => v === field).map(([k]) => Number(k));
  const one = (r: string[], field: PartField) => { const c = col(field)[0]; return c === undefined ? "" : r[c] ?? ""; };
  const parts: Part[] = [];
  for (const r of rows) {
    const length = num(one(r, "length")) * f;
    const width = num(one(r, "width")) * f;
    if (!(length > 0) || !(width > 0)) continue; // ligne de total, titre, vide…
    const qtyRaw = one(r, "qty");
    const qty = qtyRaw === "" ? 1 : Math.max(0, Math.round(num(qtyRaw)));
    if (qty === 0) continue;
    let edgesL = 0, edgesW = 0, edgeMaterial = one(r, "edgeMaterial");
    const sides = (["edgeL1", "edgeL2", "edgeW1", "edgeW2"] as PartField[]).map((s) => one(r, s));
    if (col("edgeL1").length || col("edgeL2").length || col("edgeW1").length || col("edgeW2").length) {
      edgesL = Number(hasEdge(sides[0])) + Number(hasEdge(sides[1]));
      edgesW = Number(hasEdge(sides[2])) + Number(hasEdge(sides[3]));
      if (!edgeMaterial) edgeMaterial = sides.find((x) => hasEdge(x) && !/^[01]$/.test(x.trim())) ?? "";
    } else {
      const edgeCols = col("edge");
      if (edgeCols.length >= 4) {
        const v = edgeCols.slice(0, 4).map((c) => r[c]);
        edgesL = Number(hasEdge(v[0])) + Number(hasEdge(v[1]));
        edgesW = Number(hasEdge(v[2])) + Number(hasEdge(v[3]));
        if (!edgeMaterial) edgeMaterial = v.find((x) => hasEdge(x) && !/^[01]$/.test((x ?? "").trim())) ?? "";
      } else if (edgeCols.length) {
        const e = parseEdgeSummary(r[edgeCols[0]] ?? "");
        edgesL = e.l; edgesW = e.w;
      }
    }
    parts.push({
      name: one(r, "name") || `Pièce ${parts.length + 1}`,
      length: Math.round(length * 10) / 10,
      width: Math.round(width * 10) / 10,
      thickness: Math.round(num(one(r, "thickness")) * f * 10) / 10,
      qty, material: one(r, "material"), edgesL, edgesW, edgeMaterial,
      grain: one(r, "grain"), note: one(r, "note"),
    });
  }
  return parts;
}

// ---------------- XML ----------------

interface XNode { tag: string; attrs: Record<string, string>; children: XNode[]; text: string }

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");

/** Petit lecteur XML (suffisant pour les exports de listes de pièces). */
export function parseXmlTree(xml: string): XNode {
  const root: XNode = { tag: "#root", attrs: {}, children: [], text: "" };
  const stack: XNode[] = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs: Record<string, string> = {};
      const ar = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let a: RegExpExecArray | null;
      while ((a = ar.exec(m[4] ?? ""))) attrs[a[1]] = decode(a[3] ?? a[4] ?? "");
      const node: XNode = { tag: m[3], attrs, children: [], text: "" };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6]) top.text += decode(m[6]);
  }
  return root;
}

const localName = (t: string) => t.split(":").pop() ?? t;

/** Valeurs « à plat » d'un élément : attributs + enfants simples (texte). */
function flatten(n: XNode): Record<string, string> {
  const out: Record<string, string> = { ...n.attrs };
  for (const c of n.children) {
    if (c.children.length === 0) out[localName(c.tag)] = c.text.trim();
    else if (c.children.every((g) => g.children.length === 0) && Object.keys(c.attrs).length === 0) {
      // ex. <Dimensions><Length>…</Length><Width>…</Width></Dimensions>
      for (const g of c.children) out[localName(g.tag)] = g.text.trim();
    }
    for (const [k, v] of Object.entries(c.attrs)) if (!(k in out)) out[`${localName(c.tag)} ${k}`] = v;
  }
  return out;
}

/**
 * XML → tableau : cherche les éléments qui ressemblent à des pièces (avec longueur et largeur)
 * et renvoie un en-tête et des lignes, comme pour un CSV.
 */
export function xmlToRows(xml: string): { headers: string[]; rows: string[][] } {
  const root = parseXmlTree(xml);
  const groups = new Map<string, Record<string, string>[]>();
  const walk = (n: XNode) => {
    for (const c of n.children) {
      const flat = flatten(c);
      const fields = new Set(Object.keys(flat).map(guessField));
      if (fields.has("length") && fields.has("width")) {
        const key = localName(c.tag);
        groups.set(key, [...(groups.get(key) ?? []), flat]);
      }
      walk(c);
    }
  };
  walk(root);
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  const headers = [...new Set(best.flatMap((r) => Object.keys(r)))];
  return { headers, rows: best.map((r) => headers.map((h) => r[h] ?? "")) };
}

/** Lecture complète d'un fichier : renvoie en-têtes, lignes et correspondance proposée. */
export function readPartsFile(name: string, text: string): { headers: string[]; rows: string[][]; mapping: Record<number, PartField | null>; unit: Unit } {
  const isXml = /\.xml$/i.test(name) || /^\s*(<\?xml|<[A-Za-z])/.test(text);
  let headers: string[], rows: string[][];
  if (isXml) ({ headers, rows } = xmlToRows(text));
  else {
    const all = parseCsv(text);
    const h = findHeaderRow(all);
    headers = all[h] ?? [];
    rows = all.slice(h + 1);
  }
  const mapping = autoMapping(headers);
  const li = Object.entries(mapping).find(([, v]) => v === "length")?.[0];
  const unit = li === undefined ? "mm" : guessUnit(rows.map((r) => num(r[Number(li)])));
  return { headers, rows, mapping, unit };
}

// ---------------- Calculs ----------------

export const partArea = (p: Part) => (p.length * p.width * p.qty) / 1e6; // m²
export const partEdge = (p: Part) => ((p.edgesL * p.length + p.edgesW * p.width) * p.qty) / 1000; // ml

export interface MaterialSummary { key: string; material: string; thickness: number; pieces: number; area: number }

/** Surfaces par matériau et épaisseur, pour `count` meubles. */
export function summarize(parts: Part[], count = 1) {
  const map = new Map<string, MaterialSummary>();
  let edge = 0, pieces = 0;
  for (const p of parts) {
    const key = `${p.material || "Sans matériau"}|${p.thickness}`;
    const s = map.get(key) ?? { key, material: p.material || "Sans matériau", thickness: p.thickness, pieces: 0, area: 0 };
    s.pieces += p.qty * count;
    s.area += partArea(p) * count;
    map.set(key, s);
    edge += partEdge(p) * count;
    pieces += p.qty * count;
  }
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  return {
    materials: [...map.values()].map((s) => ({ ...s, area: r3(s.area) })).sort((a, b) => b.area - a.area),
    edge: Math.round(edge * 100) / 100,
    pieces,
    area: r3([...map.values()].reduce((t, s) => t + s.area, 0)),
  };
}

/** Nombre de panneaux estimé (surface / surface utile du panneau, chute comprise). */
export function sheetsNeeded(areaM2: number, sheetL: number, sheetW: number, yieldPct = 85): number {
  const sheet = (sheetL * sheetW) / 1e6;
  if (!(sheet > 0)) return 0;
  return Math.round((areaM2 / (sheet * (yieldPct / 100))) * 100) / 100;
}

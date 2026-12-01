// Préparation d'une photo de ticket avant la lecture : recadrage sur le papier, aplanissement de l'éclairage,
// noir et blanc local, redressement. Ne dépend que des fonctions de base d'un canvas (testable hors navigateur).

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Cnv = { width: number; height: number; getContext: (t: "2d", o?: any) => any };
export type MakeCanvas = (w: number, h: number) => Cnv;

/** Zone du papier (clair, peu coloré) dans la photo : { x, y, w, h } en pixels de l'image d'origine. */
export function findPaper(img: { width: number; height: number }, make: MakeCanvas): { x: number; y: number; w: number; h: number } {
  const sc = Math.min(1, 800 / Math.max(img.width, img.height));
  const sw = Math.max(1, Math.round(img.width * sc)), sh = Math.max(1, Math.round(img.height * sc));
  const c = make(sw, sh);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, sw, sh);
  const d: Uint8ClampedArray = g.getImageData(0, 0, sw, sh).data;
  const rows = new Uint32Array(sh), cols = new Uint32Array(sw);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      const r = d[i], gg = d[i + 1], b = d[i + 2];
      if (Math.max(r, gg, b) - Math.min(r, gg, b) < 45 && (r + gg + b) / 3 > 130) { rows[y]++; cols[x]++; }
    }
  }
  const first = (a: Uint32Array, min: number) => a.findIndex((v) => v > min);
  const last = (a: Uint32Array, min: number) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] > min) return i; return -1; };
  const y0 = first(rows, 0.12 * sw), y1 = last(rows, 0.12 * sw), x0 = first(cols, 0.12 * sh), x1 = last(cols, 0.12 * sh);
  if (y0 < 0 || x0 < 0 || (x1 - x0) * (y1 - y0) < 0.2 * sw * sh) return { x: 0, y: 0, w: img.width, h: img.height };
  const m = 0.02 * Math.max(x1 - x0, y1 - y0);
  const X0 = Math.max(0, x0 - m), Y0 = Math.max(0, y0 - m), X1 = Math.min(sw, x1 + m), Y1 = Math.min(sh, y1 + m);
  return { x: X0 / sc, y: Y0 / sc, w: (X1 - X0) / sc, h: (Y1 - Y0) / sc };
}

export interface PrepOptions {
  /** true : niveaux de gris aplanis (sans noir et blanc) ; false : noir et blanc local. */
  soft: boolean;
  /** Noir et blanc : écart sous la moyenne locale pour compter comme encre. */
  C: number;
  /** Taille de la zone locale = plus grand côté / rdiv. */
  rdiv: number;
}

/** Passes de lecture essayées l'une après l'autre : les photos de tickets froissés répondent différemment. */
export const PASSES: { opt: PrepOptions; psm: "4" | "6" }[] = [
  { opt: { soft: false, C: 20, rdiv: 40 }, psm: "6" },
  { opt: { soft: true, C: 0, rdiv: 30 }, psm: "4" },
  { opt: { soft: false, C: 6, rdiv: 70 }, psm: "6" },
];

/** Photo recadrée, aplanie, en noir et blanc local ou en gris, redressée. */
export function preparePhoto(img: { width: number; height: number }, make: MakeCanvas, opt: PrepOptions = PASSES[0].opt): Cnv {
  const p = findPaper(img, make);
  const scale = Math.min(1.5, 1800 / Math.max(p.w, p.h));
  const w = Math.max(1, Math.round(p.w * scale)), h = Math.max(1, Math.round(p.h * scale));
  const c = make(w, h);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff";
  g.fillRect(0, 0, w, h);
  g.drawImage(img, p.x, p.y, p.w, p.h, 0, 0, w, h);
  const im = g.getImageData(0, 0, w, h);
  const px: Uint8ClampedArray = im.data;
  const grey = new Float32Array(w * h);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) grey[j] = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;

  // moyenne locale par image intégrale
  const W = w + 1;
  const integ = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += grey[y * w + x]; integ[(y + 1) * W + x + 1] = integ[y * W + x + 1] + row; }
  }
  const r = Math.max(12, Math.round(Math.max(w, h) / opt.rdiv));
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1);
      const sum = integ[yb * W + xb] - integ[ya * W + xb] - integ[yb * W + xa] + integ[ya * W + xa];
      const mean = sum / ((xb - xa) * (yb - ya));
      const v = opt.soft ? Math.max(0, Math.min(255, (grey[y * w + x] / Math.max(1, mean)) * 235)) : grey[y * w + x] < mean - opt.C ? 0 : 255;
      const i = (y * w + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = v;
      px[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);

  // redressement : l'angle qui rend les lignes de texte les plus nettes (variance des sommes par ligne)
  const k = Math.max(1, Math.floor(Math.max(w, h) / 450));
  const sw = Math.floor(w / k), sh = Math.floor(h / k);
  const small = make(sw, sh);
  const sg = small.getContext("2d", { willReadFrequently: true });
  sg.fillStyle = "#fff";
  sg.fillRect(0, 0, sw, sh);
  sg.drawImage(c, 0, 0, sw, sh);
  const test = make(sw, sh);
  const tg = test.getContext("2d", { willReadFrequently: true });
  let best = { v: -1, a: 0 };
  for (let a = -12; a <= 12; a += 1) {
    tg.fillStyle = "#fff";
    tg.fillRect(0, 0, sw, sh);
    tg.save();
    tg.translate(sw / 2, sh / 2);
    tg.rotate((a * Math.PI) / 180);
    tg.drawImage(small, -sw / 2, -sh / 2);
    tg.restore();
    const d: Uint8ClampedArray = tg.getImageData(0, 0, sw, sh).data;
    const rows = new Float64Array(sh);
    for (let y = 0; y < sh; y++) { let s = 0; for (let x = 0; x < sw; x++) if (d[(y * sw + x) * 4] < 128) s++; rows[y] = s; }
    const mean = rows.reduce((s, v) => s + v, 0) / sh;
    const v = rows.reduce((s, x) => s + (x - mean) * (x - mean), 0) / sh;
    if (v > best.v) best = { v, a };
  }
  if (best.a === 0) return c;
  const out = make(w, h);
  const og = out.getContext("2d", { willReadFrequently: true });
  og.fillStyle = "#fff";
  og.fillRect(0, 0, w, h);
  og.translate(w / 2, h / 2);
  og.rotate((best.a * Math.PI) / 180);
  og.drawImage(c, -w / 2, -h / 2);
  return out;
}

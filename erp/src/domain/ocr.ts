// Lecture du texte d'une photo de bon, directement dans le téléphone (aucun service externe, aucune donnée envoyée).
// Le moteur (Tesseract) et le dictionnaire français sont hébergés avec l'application dans /ocr/ :
// ils se téléchargent une seule fois (environ 5 Mo) puis restent en cache.
// Une photo de ticket froissé se lit mal d'un seul coup : on essaie jusqu'à trois préparations de l'image
// et on garde la lecture qui donne le plus de lignes fiables (idéalement, dont la somme retombe sur le total du ticket).

import { PASSES, preparePhoto, type Cnv } from "./photoPrep";
import { parseReceipt, scoreReceipt } from "./receipt";

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error("Image illisible."));
      i.src = url;
    });
  } finally {
    // l'image est déjà décodée au moment où onload est appelé
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

const makeCanvas = (w: number, h: number): Cnv => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c as unknown as Cnv;
};

/** Texte reconnu sur la photo (meilleure des passes). `onProgress` reçoit un pourcentage (0–100) et une étape. */
export async function readTextFromPhoto(file: File, onProgress: (pct: number, step: string) => void): Promise<string> {
  onProgress(2, "Préparation de la photo…");
  const img = await loadImage(file);
  onProgress(5, "Chargement du lecteur (une seule fois)…");
  const { createWorker } = await import("tesseract.js");
  const base = location.origin + "/ocr";
  let phase = 0;
  const worker = await createWorker("fra", 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/core`,
    langPath: `${base}/lang`,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(15 + Math.round(((phase + m.progress) / PASSES.length) * 85), `Lecture du bon (essai ${phase + 1}/${PASSES.length})…`);
      else if (m.status.includes("loading")) onProgress(10, "Chargement du lecteur…");
    },
  });
  try {
    let best = { text: "", score: -1 };
    for (phase = 0; phase < PASSES.length; phase++) {
      const { opt, psm } = PASSES[phase];
      const canvas = preparePhoto(img, makeCanvas, opt) as unknown as HTMLCanvasElement;
      await worker.setParameters({ preserve_interword_spaces: "1", tessedit_pageseg_mode: psm as never });
      const { data } = await worker.recognize(canvas);
      const r = parseReceipt(data.text);
      const score = scoreReceipt(r);
      if (score > best.score) best = { text: data.text, score };
      if (r.consistent) break; // lecture confirmée par le total du ticket : inutile d'essayer les autres
    }
    onProgress(100, "Terminé");
    return best.text;
  } finally {
    await worker.terminate();
  }
}

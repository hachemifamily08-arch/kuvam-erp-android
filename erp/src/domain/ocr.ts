// Lecture du texte d'une photo de bon, directement dans le téléphone (aucun service externe, aucune donnée envoyée).
// Le moteur (Tesseract) et le dictionnaire français sont hébergés avec l'application dans /ocr/ :
// ils se téléchargent une seule fois (environ 5 Mo) puis restent en cache.

/** Réduit et éclaircit la photo : niveaux de gris, contraste renforcé, 2000 px max. Améliore nettement la lecture. */
export async function prepareImage(file: File, maxSide = 2000): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error("Image illisible."));
      i.src = url;
    });
    const scale = Math.min(1.5, maxSide / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height);
    const px = d.data;
    let lo = 255, hi = 0;
    const grey = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      const v = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0;
      grey[j] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const span = Math.max(40, hi - lo);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      const v = Math.max(0, Math.min(255, ((grey[j] - lo) * 255) / span));
      px[i] = px[i + 1] = px[i + 2] = v;
    }
    g.putImageData(d, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Texte reconnu sur la photo. `onProgress` reçoit un pourcentage (0–100) et une étape. */
export async function readTextFromPhoto(file: File, onProgress: (pct: number, step: string) => void): Promise<string> {
  onProgress(2, "Préparation de la photo…");
  const canvas = await prepareImage(file);
  onProgress(5, "Chargement du lecteur (une seule fois)…");
  const { createWorker } = await import("tesseract.js");
  const base = location.origin + "/ocr";
  const worker = await createWorker("fra", 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/core`,
    langPath: `${base}/lang`,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(15 + Math.round(m.progress * 85), "Lecture du bon…");
      else if (m.status.includes("loading")) onProgress(10, "Chargement du lecteur…");
    },
  });
  try {
    await worker.setParameters({ preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(canvas);
    onProgress(100, "Terminé");
    return data.text;
  } finally {
    await worker.terminate();
  }
}

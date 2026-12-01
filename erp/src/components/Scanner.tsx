// Lecteur de QR codes et de codes-barres par la caméra du téléphone (ou douchette USB / saisie au clavier).

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, CameraOff, Keyboard } from "lucide-react";
import jsQR from "jsqr";
import { Button, Input } from "./ui";

interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect: (src: CanvasImageSource) => Promise<DetectedBarcode[]> }
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

const ALL_FORMATS = ["qr_code", "ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e", "itf", "data_matrix"];

export function Scanner({ onCode, qrOnly = false, label = "Scanner", autoStart = false }: {
  onCode: (code: string) => void;
  qrOnly?: boolean;
  label?: string;
  autoStart?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(autoStart);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const cb = useRef(onCode);
  cb.current = onCode;

  const emit = (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const now = Date.now();
    if (code === last.current.code && now - last.current.at < 2500) return; // même code lu deux fois
    last.current = { code, at: now };
    if ("vibrate" in navigator) navigator.vibrate?.(80);
    cb.current(code);
  };

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    const detector = Ctor ? new Ctor({ formats: qrOnly ? ["qr_code"] : ALL_FORMATS }) : null;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Caméra non disponible sur cet appareil.");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        const v = videoRef.current!;
        v.srcObject = stream;
        await v.play();
        let busy = false;
        const tick = async () => {
          if (stopped) return;
          if (!busy && v.readyState >= 2) {
            busy = true;
            try {
              if (detector) {
                const found = await detector.detect(v);
                if (found[0]?.rawValue) emit(found[0].rawValue);
              } else {
                const c = canvasRef.current!;
                const w = Math.min(v.videoWidth, 640);
                const h = Math.round((v.videoHeight / v.videoWidth) * w) || 480;
                c.width = w; c.height = h;
                const ctx = c.getContext("2d", { willReadFrequently: true })!;
                ctx.drawImage(v, 0, 0, w, h);
                const img = ctx.getImageData(0, 0, w, h);
                const r = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
                if (r?.data) emit(r.data);
              }
            } catch { /* image suivante */ }
            busy = false;
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (e) {
        setError(e instanceof Error && e.name === "NotAllowedError" ? "Autorisez l'accès à la caméra pour scanner." : e instanceof Error ? e.message : "Caméra indisponible.");
        setActive(false);
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active, qrOnly]);

  const submitManual = (e: FormEvent) => {
    e.preventDefault();
    if (manual.trim()) {
      last.current = { code: "", at: 0 };
      emit(manual);
      setManual("");
    }
  };

  return (
    <div className="space-y-2">
      {active && (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={videoRef} className="aspect-video w-full object-cover" playsInline muted />
          <div className="pointer-events-none absolute inset-8 rounded-lg border-2 border-amber-400/80" />
        </div>
      )}
      <canvas ref={canvasRef} className="hidden" />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={active ? "secondary" : "primary"} onClick={() => { setError(null); setActive((a) => !a); }}>
          {active ? <><CameraOff className="h-4 w-4" aria-hidden />Arrêter la caméra</> : <><Camera className="h-4 w-4" aria-hidden />{label}</>}
        </Button>
        <form onSubmit={submitManual} className="flex min-w-48 flex-1 gap-2">
          <div className="relative flex-1">
            <Keyboard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden />
            <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Ou tapez / douchette…" className="pl-9" aria-label="Saisie du code" />
          </div>
          <Button type="submit" variant="secondary">OK</Button>
        </form>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

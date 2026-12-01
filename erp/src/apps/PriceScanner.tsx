// Lecteur de bons : photo du bon fournisseur → lecture du texte → l'utilisateur vérifie → matières et prix
// sont ajoutés à la bibliothèque. Rien n'est enregistré avant le bouton « Enregistrer ».

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useAuth, authErrorMessage } from "../auth/AuthProvider";
import { saveScannedPrices } from "../data/priceLibrary";
import type { Material } from "../data/types";
import { readTextFromPhoto } from "../domain/ocr";
import { bestMatch, parseReceipt } from "../domain/receipt";
import { parseNumber } from "../domain/business";
import { formatDzd, localDate } from "../domain/dates";
import { Alert, Button, Input, Select } from "../components/ui";

interface Row {
  key: number;
  keep: boolean;
  description: string;
  unit: string;
  price: string;
  link: string; // "" = nouvelle matière, sinon id de la matière existante
  hint: string; // matière ressemblante proposée (à confirmer), "" si aucune
  low: boolean;
}

const UNITS = ["pièce", "plaque", "m²", "ml", "kg", "L", "rouleau", "sac", "boîte"];
let seq = 0;

export function PriceScanner({ materials, costs, suppliers, onClose, onSaved }: {
  materials: Material[]; costs: Map<string, number>; suppliers: string[]; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const { user } = useAuth();
  const [step, setStep] = useState<"choose" | "reading" | "review">("choose");
  const [progress, setProgress] = useState({ pct: 0, label: "" });
  const [error, setError] = useState<string | null>(null);
  const [supplier, setSupplier] = useState("");
  const [date, setDate] = useState(localDate());
  const [reference, setReference] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [rawText, setRawText] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);

  const library = useMemo(() => materials.filter((m) => m.active !== false), [materials]);

  const newRow = (p: Partial<Row> = {}): Row => ({ key: ++seq, keep: true, description: "", unit: "pièce", price: "", link: "", hint: "", low: false, ...p });

  const read = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setPhotoUrl(URL.createObjectURL(f));
    setStep("reading");
    setProgress({ pct: 0, label: "Préparation…" });
    try {
      const text = await readTextFromPhoto(f, (pct, label) => setProgress({ pct, label }));
      setRawText(text);
      const r = parseReceipt(text);
      setSupplier(r.supplier);
      if (r.date) setDate(r.date);
      setReference(r.reference);
      setRows(r.lines.map((l) => {
        const m = bestMatch(l.description, library);
        return newRow({
          description: m && m.score >= 0.75 ? m.item.name : l.description,
          unit: m?.item.unit || l.unit,
          price: String(l.unit_price),
          link: m && m.score >= 0.75 ? m.item.id : "",
          hint: m && m.score < 0.75 ? m.item.id : "",
          low: l.confidence === "bas",
        });
      }));
      setStep("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lecture impossible.");
      setStep("choose");
    }
  };

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const setLink = (key: number, id: string) => {
    const m = library.find((x) => x.id === id);
    update(key, m ? { link: id, description: m.name, unit: m.unit || "pièce" } : { link: "" });
  };

  const todo = rows.filter((r) => r.keep && r.description.trim() && (parseNumber(r.price) ?? 0) > 0);

  const save = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const res = await saveScannedPrices(
        todo.map((r) => ({ material_id: r.link || null, name: r.description.trim(), unit: r.unit, price: parseNumber(r.price) ?? 0 })),
        { date, supplier: supplier.trim(), reference: reference.trim(), uid: user.uid },
      );
      onSaved(`${res.created} matière(s) ajoutée(s), ${res.updated} prix mis à jour.`);
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-stone-100 dark:bg-stone-950">
      <header className="flex items-center gap-3 bg-stone-900 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
        <div className="flex-1 text-base font-semibold">Lire un bon fournisseur</div>
        <button onClick={onClose} className="rounded-lg p-2 hover:bg-white/15" aria-label="Fermer"><X className="h-5 w-5" /></button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4 pb-32">
        {error && <div className="mb-3"><Alert tone="danger">{error}</Alert></div>}

        {step === "choose" && (
          <div className="space-y-3">
            <p className="text-sm text-stone-600 dark:text-stone-300">
              Photographiez le ticket à plat, de face, de près (le papier remplit l'écran), bien éclairé, sans ombre ni tampon dessus. Le téléphone lit les désignations et les prix ;
              vous vérifiez avant d'enregistrer.
            </p>
            <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={pick} type="file" accept="image/*" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
            <Button className="w-full py-4 text-base" onClick={() => cam.current?.click()}><Camera className="mr-2 h-5 w-5" aria-hidden />Photographier le bon</Button>
            <Button variant="secondary" className="w-full py-3" onClick={() => pick.current?.click()}><ImagePlus className="mr-2 h-5 w-5" aria-hidden />Choisir une photo de la galerie</Button>
            <Button variant="secondary" className="w-full py-3" onClick={() => { setRows([newRow()]); setStep("review"); }}>Saisir à la main</Button>
          </div>
        )}

        {step === "reading" && (
          <div className="rounded-2xl bg-white p-6 text-center shadow-sm dark:bg-stone-900">
            <div className="text-sm font-medium">{progress.label}</div>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"><div className="h-full bg-amber-500 transition-all" style={{ width: `${progress.pct}%` }} /></div>
            <div className="mt-2 text-xs text-stone-500">{progress.pct} % — la première fois, le lecteur se télécharge (environ 5 Mo).</div>
          </div>
        )}

        {step === "review" && (
          <div className="space-y-4">
            {photoUrl && (
              <details open className="rounded-2xl bg-white p-3 shadow-sm dark:bg-stone-900">
                <summary className="cursor-pointer text-xs font-medium text-stone-500">Photo du bon (touchez pour ouvrir en grand)</summary>
                <a href={photoUrl} target="_blank" rel="noreferrer"><img src={photoUrl} alt="Bon photographié" className="mt-2 max-h-56 w-full rounded-lg object-contain" /></a>
              </details>
            )}
            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white p-4 shadow-sm dark:bg-stone-900">
              <label className="col-span-2 text-xs font-medium text-stone-500">Fournisseur
                <Input list="scan-suppliers" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Nom du fournisseur" />
                <datalist id="scan-suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
              </label>
              <label className="text-xs font-medium text-stone-500">Date du bon<Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
              <label className="text-xs font-medium text-stone-500">N° du bon<Input value={reference} onChange={(e) => setReference(e.target.value)} /></label>
            </div>

            {rows.length === 0 && <Alert tone="warning">Aucune ligne reconnue. Reprenez la photo de plus près, bien à plat, ou recopiez les lignes à la main en regardant la photo ci-dessus.</Alert>}

            {rows.map((r) => {
              const m = r.link ? library.find((x) => x.id === r.link) : undefined;
              const before = m ? costs.get(m.id) : undefined;
              const price = parseNumber(r.price);
              return (
                <div key={r.key} className={`rounded-2xl bg-white p-3 shadow-sm dark:bg-stone-900 ${r.keep ? "" : "opacity-50"} ${r.low && r.keep ? "ring-2 ring-amber-400" : ""}`}>
                  <div className="flex items-start gap-2">
                    <input type="checkbox" className="mt-3 h-5 w-5" checked={r.keep} onChange={(e) => update(r.key, { keep: e.target.checked })} aria-label="Garder cette ligne" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Input value={r.description} onChange={(e) => update(r.key, { description: e.target.value, ...(m && e.target.value !== m.name ? { link: "" } : {}) })} placeholder="Désignation" />
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-xs text-stone-500">Prix unitaire (DA)<Input inputMode="decimal" value={r.price} onChange={(e) => update(r.key, { price: e.target.value })} /></label>
                        <label className="text-xs text-stone-500">Unité
                          <Select value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })}>
                            {[...new Set([...UNITS, r.unit])].map((u) => <option key={u}>{u}</option>)}
                          </Select>
                        </label>
                      </div>
                      <label className="block text-xs text-stone-500">Matière de la bibliothèque
                        <Select value={r.link} onChange={(e) => setLink(r.key, e.target.value)}>
                          <option value="">➕ Nouvelle matière</option>
                          {library.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </Select>
                      </label>
                      {!r.link && r.hint && (
                        <button type="button" className="text-left text-xs font-medium text-amber-700 underline" onClick={() => setLink(r.key, r.hint)}>
                          Ressemble à « {library.find((x) => x.id === r.hint)?.name} » : utiliser cette matière
                        </button>
                      )}
                      {m && before != null && price != null && (
                        <div className={`text-xs font-medium ${price > before ? "text-red-600" : price < before ? "text-emerald-700" : "text-stone-500"}`}>
                          Ancien prix {formatDzd(before)} → {price === before ? "inchangé" : `${price > before ? "+" : ""}${(((price - before) / before) * 100).toFixed(1)} %`}
                        </div>
                      )}
                      {r.low && r.keep && <div className="text-xs text-amber-700">Lecture incertaine : vérifiez le prix.</div>}
                    </div>
                    <button className="rounded-lg p-2 text-stone-400 hover:text-red-600" aria-label="Supprimer la ligne" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 className="h-5 w-5" /></button>
                  </div>
                </div>
              );
            })}

            <Button variant="secondary" className="w-full py-3" onClick={() => setRows((rs) => [...rs, newRow()])}><Plus className="mr-2 h-4 w-4" aria-hidden />Ajouter une ligne</Button>

            {rawText && (
              <details className="rounded-2xl bg-white p-3 text-xs shadow-sm dark:bg-stone-900">
                <summary className="cursor-pointer font-medium text-stone-500">Texte lu sur la photo</summary>
                <pre className="mt-2 whitespace-pre-wrap break-words text-stone-600 dark:text-stone-300">{rawText}</pre>
              </details>
            )}
          </div>
        )}
      </div>

      {step === "review" && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex gap-3 border-t border-stone-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-stone-800 dark:bg-stone-900">
          <Button variant="secondary" className="py-3" onClick={() => { setStep("choose"); setRows([]); setRawText(""); }}>Recommencer</Button>
          <Button className="flex-1 py-3" disabled={busy || todo.length === 0} onClick={() => void save()}>{busy ? "Enregistrement…" : `Enregistrer ${todo.length} prix`}</Button>
        </div>
      )}
    </div>
  );
}

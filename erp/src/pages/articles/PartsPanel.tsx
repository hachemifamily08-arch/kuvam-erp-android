// Onglet « Pièces » d'un produit : import d'une liste de pièces (CSV / XML), débit, mise à jour de la nomenclature.

import { useMemo, useState } from "react";
import { FileUp, Printer, Wand2 } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { applyToBom, saveParts, type ProductParts } from "../../data/parts";
import type { BomLine, Material } from "../../data/types";
import { Modal } from "../../components/Modal";
import { Alert, Button, Field, Select } from "../../components/ui";
import { FIELD_LABELS, readPartsFile, rowsToParts, sheetsNeeded, summarize, type Part, type PartField, type Unit } from "../../domain/parts";
import { formatDateFr } from "../../domain/dates";
import { norm } from "../../domain/business";

const EDIT_ROLES = ["ADMIN", "ATELIER"];
const fmt = (n: number, d = 2) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(n);

/** Tableau des pièces (aussi utilisé sur le téléphone de l'atelier). */
export function PartsTable({ parts, count = 1 }: { parts: Part[]; count?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-stone-500">
          <tr><th className="py-1.5 pr-2">Pièce</th><th className="py-1.5 pr-2 text-right">L × l × ép.</th><th className="py-1.5 pr-2 text-right">Qté</th><th className="py-1.5 pr-2">Matériau</th><th className="py-1.5">Chants</th></tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
          {parts.map((p, i) => (
            <tr key={i} className="align-top">
              <td className="py-1.5 pr-2 font-medium">{p.name}{p.note && <div className="text-xs font-normal text-stone-500">{p.note}</div>}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{fmt(p.length, 1)} × {fmt(p.width, 1)}{p.thickness ? ` × ${fmt(p.thickness, 1)}` : ""}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums font-semibold">{p.qty * count}</td>
              <td className="py-1.5 pr-2">{p.material || "—"}{p.grain && <div className="text-xs text-stone-500">fil : {p.grain}</div>}</td>
              <td className="py-1.5 text-xs">{p.edgesL || p.edgesW ? `${p.edgesL} long · ${p.edgesW} court${p.edgeMaterial ? ` (${p.edgeMaterial})` : ""}` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ImportDialog({ productId, onClose }: { productId: string; onClose: () => void }) {
  const { user } = useAuth();
  const [file, setFile] = useState<{ name: string; headers: string[]; rows: string[][] } | null>(null);
  const [mapping, setMapping] = useState<Record<number, PartField | null>>({});
  const [unit, setUnit] = useState<Unit>("mm");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const parts = useMemo(() => (file ? rowsToParts(file.rows, mapping, unit) : []), [file, mapping, unit]);
  const mapped = new Set(Object.values(mapping));

  const load = async (f: File) => {
    setError(null);
    try {
      const buf = await f.arrayBuffer();
      let text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
      if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buf); // fichiers Excel français
      const r = readPartsFile(f.name, text);
      if (r.headers.length === 0) throw new Error("Aucune liste de pièces trouvée dans ce fichier.");
      setFile({ name: f.name, headers: r.headers, rows: r.rows });
      setMapping(r.mapping);
      setUnit(r.unit);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fichier illisible.");
    }
  };

  const save = async () => {
    if (!file || parts.length === 0) return;
    setBusy(true); setError(null);
    try { await saveParts(productId, parts, file.name, user!.uid); onClose(); }
    catch (e) { setError(authErrorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Importer la liste de pièces" wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={save} disabled={busy || parts.length === 0}>{busy ? "Enregistrement…" : `Enregistrer ${parts.length} pièce(s)`}</Button></>}>
      <p className="mb-3 text-sm text-stone-600 dark:text-stone-300">
        Fichier CSV, TXT ou XML exporté par votre logiciel de conception (Polyboard, Kuvam Board, OpenCutList, Excel…).
        Les colonnes sont reconnues automatiquement ; corrigez-les si besoin.
      </p>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-stone-400 px-4 py-3 text-sm hover:bg-stone-50 dark:hover:bg-stone-800">
        <FileUp className="h-4 w-4" aria-hidden />{file ? file.name : "Choisir le fichier…"}
        <input type="file" accept=".csv,.txt,.xml,.tsv,text/csv,text/xml,application/xml" className="hidden" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
      </label>
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
      {file && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            {file.headers.map((h, i) => (
              <Field key={i} label={h || `Colonne ${i + 1}`} htmlFor={`map-${i}`}>
                <Select id={`map-${i}`} value={mapping[i] ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [i]: (e.target.value || null) as PartField | null }))}>
                  <option value="">— ignorer —</option>
                  {(Object.keys(FIELD_LABELS) as PartField[]).map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
                </Select>
              </Field>
            ))}
            <Field label="Unité des dimensions" htmlFor="map-unit">
              <Select id="map-unit" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
                <option value="mm">millimètres</option><option value="cm">centimètres</option><option value="m">mètres</option>
              </Select>
            </Field>
          </div>
          {(!mapped.has("length") || !mapped.has("width")) && <div className="mt-3"><Alert>Indiquez au moins les colonnes Longueur et Largeur.</Alert></div>}
          <div className="mt-4 max-h-72 overflow-y-auto rounded-lg border border-stone-200 p-2 dark:border-stone-800">
            {parts.length ? <PartsTable parts={parts} /> : <p className="p-4 text-center text-sm text-stone-500">Aucune pièce lue pour l'instant.</p>}
          </div>
        </>
      )}
    </Modal>
  );
}

export function PartsPanel({ productId, entry, materials, bom }: { productId: string; entry: ProductParts | undefined; materials: Material[]; bom: BomLine[] }) {
  const { role } = useAuth();
  const canEdit = !!role && EDIT_ROLES.includes(role);
  const [importing, setImporting] = useState(false);
  const [bomOpen, setBomOpen] = useState(false);
  const parts = entry?.parts ?? [];
  const sum = summarize(parts);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {canEdit && <Button variant="secondary" onClick={() => setImporting(true)}><FileUp className="h-4 w-4" aria-hidden />{parts.length ? "Remplacer la liste" : "Importer CSV / XML"}</Button>}
        {parts.length > 0 && <a href={`/imprimer/pieces/${productId}`} target="_blank" rel="noopener" className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800"><Printer className="h-4 w-4" aria-hidden />Fiche de débit</a>}
        {parts.length > 0 && canEdit && <Button variant="ghost" onClick={() => setBomOpen(true)}><Wand2 className="h-4 w-4" aria-hidden />Remplir la nomenclature</Button>}
        {entry?.source_file && <span className="ml-auto text-xs text-stone-500">{entry.source_file} · {formatDateFr(entry.imported_at)}</span>}
      </div>
      {parts.length === 0 ? (
        <p className="py-6 text-center text-sm text-stone-500">Aucune liste de pièces pour ce produit.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <span><strong>{sum.pieces}</strong> pièces</span>
            <span><strong>{fmt(sum.area, 3)} m²</strong> de panneaux</span>
            <span><strong>{fmt(sum.edge)} m</strong> de chant</span>
          </div>
          <ul className="mb-3 space-y-0.5 text-xs text-stone-600 dark:text-stone-300">
            {sum.materials.map((m) => <li key={m.key}>{m.material}{m.thickness ? ` ${m.thickness} mm` : ""} : {fmt(m.area, 3)} m² ({m.pieces} pièces)</li>)}
          </ul>
          <PartsTable parts={parts} />
        </>
      )}
      {importing && <ImportDialog productId={productId} onClose={() => setImporting(false)} />}
      {bomOpen && <BomFromParts productId={productId} parts={parts} materials={materials} bom={bom} onClose={() => setBomOpen(false)} />}
    </div>
  );
}

/** Propose les quantités de matières (panneaux en m² ou en feuilles, chant en mètres) à partir des pièces. */
function BomFromParts({ productId, parts, materials, bom, onClose }: { productId: string; parts: Part[]; materials: Material[]; bom: BomLine[]; onClose: () => void }) {
  const sum = summarize(parts);
  const guess = (label: string) => {
    const n = norm(label);
    return materials.find((m) => n && (norm(m.name) === n || n.includes(norm(m.name)) || norm(m.name).includes(n)))?.id ?? "";
  };
  const qtyFor = (materialId: string, area: number) => {
    const m = materials.find((x) => x.id === materialId);
    if (!m) return area;
    if (m.sheet_l && m.sheet_w && !/m2|m²|metre carre/i.test(m.unit ?? "")) return sheetsNeeded(area, m.sheet_l, m.sheet_w);
    return Math.round(area * 1000) / 1000;
  };
  const edgeNames = [...new Set(parts.filter((p) => p.edgesL || p.edgesW).map((p) => p.edgeMaterial || "Chant"))];
  const [panelSel, setPanelSel] = useState<Record<string, string>>(() => Object.fromEntries(sum.materials.map((m) => [m.key, guess(m.material)])));
  const [edgeSel, setEdgeSel] = useState(() => guess(edgeNames[0] ?? "chant"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lines = [
    ...sum.materials.map((m) => ({ material_id: panelSel[m.key] ?? "", qty: qtyFor(panelSel[m.key] ?? "", m.area) })),
    ...(sum.edge > 0 ? [{ material_id: edgeSel, qty: Math.round(sum.edge * 1.1 * 100) / 100 }] : []), // +10 % de chute de chant
  ].filter((l) => l.material_id);
  // Regroupe si deux groupes pointent vers la même matière
  const merged = Object.values(lines.reduce<Record<string, { material_id: string; qty: number }>>((acc, l) => {
    acc[l.material_id] = { material_id: l.material_id, qty: Math.round(((acc[l.material_id]?.qty ?? 0) + l.qty) * 1000) / 1000 };
    return acc;
  }, {}));

  const go = async () => {
    setBusy(true); setError(null);
    try { await applyToBom(productId, merged, bom); onClose(); }
    catch (e) { setError(authErrorMessage(e)); }
    finally { setBusy(false); }
  };
  const unitOf = (id: string) => {
    const m = materials.find((x) => x.id === id);
    return m ? (m.sheet_l && m.sheet_w && !/m2|m²/i.test(m.unit ?? "") ? "feuille(s)" : m.unit ?? "") : "";
  };

  return (
    <Modal open onClose={onClose} title="Remplir la nomenclature depuis les pièces" wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={go} disabled={busy || merged.length === 0}>Mettre à jour {merged.length} ligne(s)</Button></>}>
      <p className="mb-3 text-sm text-stone-600 dark:text-stone-300">Associez chaque matériau du fichier à une matière du stock. Panneaux : en feuilles si le format de feuille est renseigné (85 % de rendement), sinon en m². Chant : en mètres, +10 %.</p>
      <div className="space-y-3">
        {sum.materials.map((m) => (
          <div key={m.key} className="grid items-end gap-2 sm:grid-cols-[1fr_16rem_8rem]">
            <div className="text-sm"><div className="font-medium">{m.material}{m.thickness ? ` ${m.thickness} mm` : ""}</div><div className="text-xs text-stone-500">{fmt(m.area, 3)} m²</div></div>
            <Select value={panelSel[m.key] ?? ""} onChange={(e) => setPanelSel((s) => ({ ...s, [m.key]: e.target.value }))} aria-label={`Matière pour ${m.material}`}>
              <option value="">— ne pas ajouter —</option>{materials.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
            <div className="text-right text-sm tabular-nums">{panelSel[m.key] ? `${fmt(qtyFor(panelSel[m.key], m.area), 3)} ${unitOf(panelSel[m.key])}` : "—"}</div>
          </div>
        ))}
        {sum.edge > 0 && (
          <div className="grid items-end gap-2 sm:grid-cols-[1fr_16rem_8rem]">
            <div className="text-sm"><div className="font-medium">Chant {edgeNames.join(", ")}</div><div className="text-xs text-stone-500">{fmt(sum.edge)} m</div></div>
            <Select value={edgeSel} onChange={(e) => setEdgeSel(e.target.value)} aria-label="Matière pour le chant">
              <option value="">— ne pas ajouter —</option>{materials.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
            <div className="text-right text-sm tabular-nums">{edgeSel ? `${fmt(sum.edge * 1.1)} ${unitOf(edgeSel) || "m"}` : "—"}</div>
          </div>
        )}
      </div>
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Modal>
  );
}

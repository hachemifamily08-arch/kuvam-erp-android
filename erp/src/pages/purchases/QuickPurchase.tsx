// Bon d'achat rapide (pensé pour le téléphone) : photo du bon, scan des codes-barres des articles,
// quantités et prix, paiement, entrée en stock immédiate.

import { useMemo, useState } from "react";
import { Camera, Minus, Plus, Trash2 } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { canSeeCosts } from "../../auth/roles";
import { saveDocConfirmed } from "../../data/store";
import { compressPhoto, createPurchase, SUPPLIER_PAYMENT_METHODS } from "../../data/purchases";
import type { Material, Product, Supplier } from "../../data/types";
import { Scanner } from "../../components/Scanner";
import { Modal } from "../../components/Modal";
import { Alert, Button, Field, Input, Select } from "../../components/ui";
import { norm, parseNumber } from "../../domain/business";
import { formatDzd, localDate } from "../../domain/dates";

interface Line { key: string; material_id: string | null; product_id: string | null; label: string; unit: string; qty: string; unit_price: string }
let seq = 0;

export function QuickPurchase({ suppliers, materials, products, onClose, onSaved }: {
  suppliers: Supplier[]; materials: Material[]; products: Product[]; onClose: () => void; onSaved: (number: string) => void;
}) {
  const { user, role } = useAuth();
  const [supplierId, setSupplierId] = useState("");
  const [newSupplier, setNewSupplier] = useState("");
  const [date, setDate] = useState(localDate());
  const [reference, setReference] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [paid, setPaid] = useState<"tout" | "rien" | "partiel">("tout");
  const [paidAmount, setPaidAmount] = useState("");
  const [method, setMethod] = useState("Espèces");
  const [received, setReceived] = useState(true);
  const [pick, setPick] = useState("");
  const [unknown, setUnknown] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const showLegacyCost = canSeeCosts(role);

  const total = useMemo(() => lines.reduce((s, l) => s + (parseNumber(l.qty) ?? 0) * (parseNumber(l.unit_price) ?? 0), 0), [lines]);

  const addArticle = (kind: "m" | "p", id: string) => {
    const m = kind === "m" ? materials.find((x) => x.id === id) : undefined;
    const p = kind === "p" ? products.find((x) => x.id === id) : undefined;
    if (!m && !p) return;
    setLines((ls) => {
      const i = ls.findIndex((l) => (kind === "m" ? l.material_id === id : l.product_id === id));
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: String((parseNumber(l.qty) ?? 0) + 1) } : l));
      const price = showLegacyCost ? (m?.cost ?? p?.cost) : undefined;
      return [...ls, { key: `q${++seq}`, material_id: m?.id ?? null, product_id: p?.id ?? null, label: (m ?? p)!.name, unit: m?.unit ?? "pièce", qty: "1", unit_price: price != null ? String(price) : "" }];
    });
  };

  const onScan = (code: string) => {
    const c = norm(code);
    const m = materials.find((x) => norm(x.barcode) === c || norm(x.ref) === c);
    if (m) { addArticle("m", m.id); setMessage({ tone: "info", text: `+1 ${m.name}` }); setUnknown(null); return; }
    const p = products.find((x) => norm(x.sku) === c || norm(x.ref) === c);
    if (p) { addArticle("p", p.id); setMessage({ tone: "info", text: `+1 ${p.name}` }); setUnknown(null); return; }
    setUnknown(code.trim());
    setMessage(null);
  };

  /** Code-barres inconnu : on l'enregistre sur la matière choisie, pour les prochains scans. */
  const linkUnknown = async (materialId: string) => {
    if (!unknown || !materialId) return;
    try {
      await saveDocConfirmed("materials", materialId, { barcode: unknown });
      addArticle("m", materialId);
      setMessage({ tone: "info", text: `Code ${unknown} associé à ${materials.find((m) => m.id === materialId)?.name}.` });
      setUnknown(null);
    } catch (e) { setMessage({ tone: "danger", text: authErrorMessage(e) }); }
  };

  const takePhoto = async (f: File | undefined) => {
    if (!f) return;
    try { setPhoto(await compressPhoto(f)); } catch (e) { setMessage({ tone: "danger", text: e instanceof Error ? e.message : "Photo illisible." }); }
  };

  const save = async () => {
    if (!supplierId && !newSupplier.trim()) return setMessage({ tone: "danger", text: "Choisissez le fournisseur." });
    if (lines.length === 0) return setMessage({ tone: "danger", text: "Scannez ou ajoutez au moins un article." });
    if (lines.some((l) => !((parseNumber(l.qty) ?? 0) > 0))) return setMessage({ tone: "danger", text: "Une quantité est vide." });
    setBusy(true); setMessage(null);
    try {
      let sid = supplierId;
      if (!sid) sid = await saveDocConfirmed("suppliers", null, { name: newSupplier.trim(), active: true });
      const paidValue = paid === "tout" ? total : paid === "rien" ? 0 : parseNumber(paidAmount) ?? 0;
      const r = await createPurchase({
        supplier_id: Number(sid), date, reference, paid: paidValue, payment_method: paidValue > 0 ? method : "", notes: "", received, photo,
      }, lines.map((l) => ({ material_id: l.material_id, product_id: l.product_id, description: l.material_id || l.product_id ? "" : l.label, qty: parseNumber(l.qty) ?? 0, unit_price: parseNumber(l.unit_price) ?? 0 })), user!.uid);
      onSaved(r.number);
      onClose();
    } catch (e) {
      setMessage({ tone: "danger", text: authErrorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const setLine = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const sortedMaterials = [...materials].sort((a, b) => a.name.localeCompare(b.name, "fr"));

  return (
    <Modal open onClose={onClose} title="Bon d'achat rapide" wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button onClick={save} disabled={busy}>{busy ? "Enregistrement…" : `Enregistrer · ${formatDzd(total)}`}</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Fournisseur" htmlFor="qp-sup">
            <Select id="qp-sup" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">— Nouveau fournisseur —</option>
              {[...suppliers].filter((s) => s.active !== false).sort((a, b) => a.name.localeCompare(b.name, "fr")).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          {!supplierId && <Field label="Nom du nouveau fournisseur" htmlFor="qp-newsup"><Input id="qp-newsup" value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)} /></Field>}
          <Field label="Date" htmlFor="qp-date"><Input id="qp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="N° du bon / facture fournisseur" htmlFor="qp-ref"><Input id="qp-ref" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800">
            <Camera className="h-4 w-4" aria-hidden />{photo ? "Reprendre la photo" : "Photo du bon"}
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => takePhoto(e.target.files?.[0])} />
          </label>
          {photo && <img src={photo} alt="Photo du bon" className="h-16 rounded border border-stone-300 object-cover" />}
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold">Articles</h3>
          <Scanner label="Scanner un code-barres" onCode={onScan} />
          {unknown && (
            <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/40">
              Code <strong>{unknown}</strong> inconnu. Associer à une matière :
              <Select className="mt-2" value="" onChange={(e) => linkUnknown(e.target.value)} aria-label="Associer le code à une matière">
                <option value="">— choisir —</option>{sortedMaterials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </div>
          )}
          <div className="mt-2 flex gap-2">
            <Select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Ajouter un article sans code-barres">
              <option value="">Ajouter sans scanner…</option>
              <optgroup label="Matières">{sortedMaterials.map((m) => <option key={m.id} value={`m:${m.id}`}>{m.name}</option>)}</optgroup>
              <optgroup label="Produits">{[...products].sort((a, b) => a.name.localeCompare(b.name, "fr")).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}</optgroup>
            </Select>
            <Button variant="secondary" disabled={!pick} onClick={() => { const [k, id] = pick.split(":"); addArticle(k as "m" | "p", id); setPick(""); }}><Plus className="h-4 w-4" aria-hidden />Ajouter</Button>
          </div>

          <ul className="mt-3 divide-y divide-stone-100 dark:divide-stone-800">
            {lines.map((l) => (
              <li key={l.key} className="grid grid-cols-[1fr_auto] items-center gap-2 py-2 sm:grid-cols-[1fr_9rem_8rem_7rem_2rem]">
                <div className="text-sm font-medium">{l.label}<div className="text-xs text-stone-500">{l.unit}</div></div>
                <div className="flex items-center gap-1">
                  <button type="button" className="rounded border border-stone-300 p-1.5 dark:border-stone-700" onClick={() => setLine(l.key, { qty: String(Math.max((parseNumber(l.qty) ?? 0) - 1, 0)) })} aria-label="Moins"><Minus className="h-4 w-4" /></button>
                  <Input className="w-16 text-center" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} aria-label="Quantité" />
                  <button type="button" className="rounded border border-stone-300 p-1.5 dark:border-stone-700" onClick={() => setLine(l.key, { qty: String((parseNumber(l.qty) ?? 0) + 1) })} aria-label="Plus"><Plus className="h-4 w-4" /></button>
                </div>
                <Input inputMode="decimal" className="text-right" placeholder="Prix unit." value={l.unit_price} onChange={(e) => setLine(l.key, { unit_price: e.target.value })} aria-label="Prix unitaire" />
                <div className="text-right text-sm tabular-nums">{formatDzd((parseNumber(l.qty) ?? 0) * (parseNumber(l.unit_price) ?? 0))}</div>
                <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="text-stone-400 hover:text-red-600" aria-label="Retirer"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-right text-base font-semibold">Total : {formatDzd(total)}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Payé" htmlFor="qp-paid">
            <Select id="qp-paid" value={paid} onChange={(e) => setPaid(e.target.value as typeof paid)}>
              <option value="tout">Tout payé maintenant</option><option value="partiel">Payé en partie</option><option value="rien">À crédit (rien payé)</option>
            </Select>
          </Field>
          {paid === "partiel" && <Field label="Montant payé (DA)" htmlFor="qp-amt"><Input id="qp-amt" inputMode="decimal" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} /></Field>}
          {paid !== "rien" && <Field label="Mode" htmlFor="qp-method"><Select id="qp-method" value={method} onChange={(e) => setMethod(e.target.value)}>{SUPPLIER_PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</Select></Field>}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} /> Marchandise reçue : entrer les quantités en stock maintenant</label>
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
      </div>
    </Modal>
  );
}

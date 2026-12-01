import { useMemo, useState, type FormEvent } from "react";
import { ArrowDownUp, Plus, Trash2 } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { canSeeCosts, canSeeSalePrices, type Role } from "../../auth/roles";
import { recordStockMove, removeDoc, saveDocConfirmed, useCollection } from "../../data/store";
import type { ArticleKind, BomLine, Material, Product, StockMove, Supplier } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, Tabs, TextArea } from "../../components/Modal";
import { Alert, Badge, Button, Field, Input, PageHeader, Select } from "../../components/ui";
import { inventoryGap, parseNumber, signedQty, stockLevel, type MoveKind } from "../../domain/business";
import { formatDateFr, formatDzd } from "../../domain/dates";
import { effectiveCost, saveCost, useBascule, useCostMap } from "../../data/sensitive";
import { usePartsMap, type ProductParts } from "../../data/parts";
import { PartsPanel } from "./PartsPanel";

type Article = (Product | Material) & { __kind: ArticleKind };
const CAN_EDIT_ARTICLES: Role[] = ["ADMIN", "LOGISTIQUE"];
const CAN_EDIT_BOM: Role[] = ["ADMIN", "ATELIER"];
const fmtQty = (n: number | undefined, unit?: string) =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format(Number(n ?? 0))}${unit ? ` ${unit}` : ""}`;

function StockBadge({ stock, min, unit }: { stock?: number; min?: number; unit?: string }) {
  const lvl = stockLevel(stock, min);
  return <Badge tone={lvl === "rupture" ? "danger" : lvl === "bas" ? "warning" : "success"}>{fmtQty(stock, unit)}</Badge>;
}

// ---------------- Formulaire article ----------------

function ArticleForm({ kind, article, suppliers, showCost, costsMoved, onClose }: {
  kind: ArticleKind; article: Article | null; suppliers: Supplier[]; showCost: boolean; costsMoved: boolean; onClose: () => void;
}) {
  const p = article as (Product & Material) | null;
  const [d, setD] = useState({
    name: p?.name ?? "", ref: p?.ref ?? "", sku: p?.sku ?? "", category: p?.category ?? "", description: p?.description ?? "",
    price: p?.price != null ? String(p.price) : "", cost: p?.cost != null ? String(p.cost) : "",
    min_stock: p?.min_stock != null ? String(p.min_stock) : "", tva_pct: p?.tva_pct != null ? String(p.tva_pct) : "",
    length_mm: p?.length_mm != null ? String(p.length_mm) : "", depth_mm: p?.depth_mm != null ? String(p.depth_mm) : "", height_mm: p?.height_mm != null ? String(p.height_mm) : "",
    unit: p?.unit ?? "pièce", thickness: p?.thickness != null ? String(p.thickness) : "",
    sheet_l: p?.sheet_l != null ? String(p.sheet_l) : "", sheet_w: p?.sheet_w != null ? String(p.sheet_w) : "",
    barcode: p?.barcode ?? "", supplier_id: p?.supplier_id != null ? String(p.supplier_id) : "",
    initial_stock: "", active: p?.active !== false,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const set = (k: keyof typeof d, v: string | boolean) => setD((x) => ({ ...x, [k]: v }));
  const num = (k: keyof typeof d) => (
    <Input id={`a-${k}`} inputMode="decimal" value={d[k] as string} onChange={(e) => set(k, e.target.value)} />
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (d.name.trim().length < 2) return setError("Le nom est obligatoire.");
    setBusy(true);
    setError(null);
    try {
      const common: Record<string, unknown> = {
        name: d.name, ref: d.ref, category: d.category, min_stock: parseNumber(d.min_stock) ?? 0, active: d.active,
      };
      // Avant la bascule, le coût reste dans la fiche (lu par l'ancien ERP) ; après, il est rangé à part.
      if (showCost && !costsMoved) common.cost = parseNumber(d.cost) ?? 0;
      const data = kind === "products"
        ? { ...common, sku: d.sku, description: d.description, price: parseNumber(d.price) ?? 0, tva_pct: parseNumber(d.tva_pct) ?? 0,
            length_mm: parseNumber(d.length_mm), depth_mm: parseNumber(d.depth_mm), height_mm: parseNumber(d.height_mm) }
        : { ...common, unit: d.unit || "pièce", thickness: parseNumber(d.thickness), sheet_l: parseNumber(d.sheet_l), sheet_w: parseNumber(d.sheet_w),
            barcode: d.barcode, supplier_id: d.supplier_id ? Number(d.supplier_id) : null };
      if (!article) (data as Record<string, unknown>).stock = 0;
      const id = await saveDocConfirmed(kind, article?.id ?? null, data);
      if (showCost && costsMoved) await saveCost(kind, id, parseNumber(d.cost) ?? 0);
      const initial = parseNumber(d.initial_stock);
      if (!article && initial && user) {
        await recordStockMove({ kind, articleId: id, qty: initial, label: "Stock initial", uid: user.uid });
      }
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  const title = article ? `Modifier ${article.name}` : kind === "products" ? "Nouveau produit fini" : "Nouvelle matière";
  return (
    <Modal open onClose={onClose} title={title} wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="article-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <form id="article-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2"><Field label="Nom" htmlFor="a-name"><Input id="a-name" value={d.name} onChange={(e) => set("name", e.target.value)} autoFocus /></Field></div>
        <Field label="Référence" htmlFor="a-ref"><Input id="a-ref" value={d.ref} onChange={(e) => set("ref", e.target.value)} /></Field>
        <Field label="Catégorie" htmlFor="a-category" hint={kind === "materials" ? "Ex. : Panneau, Consommable, Quincaillerie" : "Ex. : petit meuble, calligraphie"}>
          <Input id="a-category" value={d.category} onChange={(e) => set("category", e.target.value)} />
        </Field>
        {kind === "products" ? (
          <>
            <Field label="Code article (SKU)" htmlFor="a-sku"><Input id="a-sku" value={d.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
            <Field label="Prix de vente (DA)" htmlFor="a-price">{num("price")}</Field>
            <Field label="TVA (%)" htmlFor="a-tva_pct">{num("tva_pct")}</Field>
            <Field label="Seuil d'alerte" htmlFor="a-min_stock">{num("min_stock")}</Field>
            <Field label="Longueur (mm)" htmlFor="a-length_mm">{num("length_mm")}</Field>
            <Field label="Profondeur (mm)" htmlFor="a-depth_mm">{num("depth_mm")}</Field>
            <Field label="Hauteur (mm)" htmlFor="a-height_mm">{num("height_mm")}</Field>
            <div className="sm:col-span-2"><Field label="Description" htmlFor="a-desc"><TextArea id="a-desc" rows={2} value={d.description} onChange={(e) => set("description", e.target.value)} /></Field></div>
          </>
        ) : (
          <>
            <Field label="Unité" htmlFor="a-unit">
              <Select id="a-unit" value={d.unit} onChange={(e) => set("unit", e.target.value)}>
                {["pièce", "feuille", "ml", "m²", "kg", "litre", "boîte", "rouleau"].map((u) => <option key={u}>{u}</option>)}
              </Select>
            </Field>
            <Field label="Seuil d'alerte" htmlFor="a-min_stock">{num("min_stock")}</Field>
            <Field label="Épaisseur (mm)" htmlFor="a-thickness">{num("thickness")}</Field>
            <Field label="Fournisseur" htmlFor="a-supplier">
              <Select id="a-supplier" value={d.supplier_id} onChange={(e) => set("supplier_id", e.target.value)}>
                <option value="">— Aucun —</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="Longueur feuille (mm)" htmlFor="a-sheet_l">{num("sheet_l")}</Field>
            <Field label="Largeur feuille (mm)" htmlFor="a-sheet_w">{num("sheet_w")}</Field>
            <Field label="Code-barres" htmlFor="a-barcode"><Input id="a-barcode" value={d.barcode} onChange={(e) => set("barcode", e.target.value)} /></Field>
          </>
        )}
        {showCost && <Field label={kind === "products" ? "Coût de revient (DA)" : "Coût d'achat (DA)"} htmlFor="a-cost">{num("cost")}</Field>}
        {!article && <Field label="Stock de départ" htmlFor="a-initial_stock" hint="Enregistré comme mouvement « Stock initial »">{num("initial_stock")}</Field>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.active} onChange={(e) => set("active", e.target.checked)} /> Article actif</label>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

// ---------------- Mouvement de stock ----------------

function StockMoveForm({ article, onClose }: { article: Article; onClose: () => void }) {
  const { user } = useAuth();
  const unit = (article as Material).unit;
  const [kind, setKind] = useState<MoveKind>("Entrée");
  const [qty, setQty] = useState("");
  const [ref, setRef] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = Number(article.stock ?? 0);
  const value = parseNumber(qty);
  const delta = value === undefined ? undefined : kind === "Inventaire" ? inventoryGap(current, value) : signedQty(kind, value);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (value === undefined || (kind !== "Inventaire" && value <= 0)) return setError("Saisissez une quantité positive.");
    if (delta === 0) return setError("Le stock compté est égal au stock actuel : rien à enregistrer.");
    if ((kind === "Ajustement" || kind === "Inventaire") && reason.trim().length < 3) return setError("Indiquez le motif.");
    setBusy(true);
    setError(null);
    try {
      await recordStockMove({ kind: article.__kind, articleId: article.id, qty: delta!, label: kind, ref, reason, uid: user.uid });
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Mouvement de stock — ${article.name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="move-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <form id="move-form" onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm">Stock actuel : <b>{fmtQty(current, unit)}</b></p>
        <Field label="Type de mouvement" htmlFor="m-kind">
          <Select id="m-kind" value={kind} onChange={(e) => setKind(e.target.value as MoveKind)}>
            <option value="Entrée">Entrée (réception, retour)</option>
            <option value="Sortie">Sortie (consommation, casse, don)</option>
            <option value="Inventaire">Inventaire (je saisis le stock compté)</option>
          </Select>
        </Field>
        <Field label={kind === "Inventaire" ? "Stock compté" : "Quantité"} htmlFor="m-qty"
          hint={delta !== undefined ? `Nouveau stock : ${fmtQty(current + delta, unit)} (${delta > 0 ? "+" : ""}${fmtQty(delta)})` : undefined}>
          <Input id="m-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
        </Field>
        <Field label="Référence (bon, facture…)" htmlFor="m-ref"><Input id="m-ref" value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
        <Field label={kind === "Inventaire" ? "Motif (obligatoire)" : "Motif"} htmlFor="m-reason"><Input id="m-reason" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Modal>
  );
}

// ---------------- Nomenclature ----------------

function BomEditor({ product, bom, materials, role }: { product: Article; bom: BomLine[]; materials: Material[]; role: Role | null }) {
  const lines = bom.filter((b) => String(b.product_id) === product.id);
  const canEdit = !!role && CAN_EDIT_BOM.includes(role);
  const [materialId, setMaterialId] = useState("");
  const [qty, setQty] = useState("");
  const [error, setError] = useState<string | null>(null);
  const showCost = canSeeCosts(role);
  const total = lines.reduce((s, l) => s + Number(l.qty) * Number(materials.find((m) => m.id === String(l.material_id))?.cost ?? 0), 0);

  const add = async () => {
    const q = parseNumber(qty);
    if (!materialId || !q || q <= 0) return setError("Choisissez une matière et une quantité positive.");
    setError(null);
    try {
      const existing = lines.find((l) => String(l.material_id) === materialId);
      await saveDocConfirmed("bom_hardware", existing?.id ?? null, existing ? { qty: q } : { product_id: Number(product.id), material_id: Number(materialId), qty: q });
      setMaterialId(""); setQty("");
    } catch (e) {
      setError(authErrorMessage(e));
    }
  };

  return (
    <div className="space-y-3 text-sm">
      {lines.length === 0 && <p className="text-stone-500">Aucune matière dans la nomenclature de ce produit.</p>}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {lines.map((l) => {
          const m = materials.find((x) => x.id === String(l.material_id));
          return (
            <li key={l.id} className="flex items-center gap-3 py-2">
              <span className="flex-1">{m?.name ?? `Matière ${l.material_id} (supprimée)`}</span>
              <span className="tabular-nums">{fmtQty(l.qty, m?.unit)}</span>
              {showCost && <span className="w-28 text-right tabular-nums text-stone-500">{formatDzd(Number(l.qty) * Number(m?.cost ?? 0))}</span>}
              {role === "ADMIN" && (
                <button onClick={() => removeDoc("bom_hardware", l.id).catch((e) => setError(authErrorMessage(e)))} className="rounded p-1 text-stone-400 hover:text-red-600" aria-label="Retirer"><Trash2 className="h-4 w-4" /></button>
              )}
            </li>
          );
        })}
      </ul>
      {showCost && lines.length > 0 && <p className="text-right">Coût matières : <b>{formatDzd(total)}</b></p>}
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-stone-50 p-3 dark:bg-stone-800">
          <div className="min-w-40 flex-1"><Field label="Matière" htmlFor="bom-m">
            <Select id="bom-m" value={materialId} onChange={(e) => setMaterialId(e.target.value)}>
              <option value="">— Choisir —</option>
              {materials.map((m) => <option key={m.id} value={m.id}>{m.name}{m.unit ? ` (${m.unit})` : ""}</option>)}
            </Select>
          </Field></div>
          <div className="w-28"><Field label="Quantité" htmlFor="bom-q"><Input id="bom-q" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></Field></div>
          <Button onClick={() => void add()}>Ajouter</Button>
        </div>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}

// ---------------- Fiche article ----------------

function ArticleDetail({ article, moves, bom, materials, suppliers, role, partsEntry, onEdit, onMove, onClose }: {
  article: Article; moves: StockMove[]; bom: BomLine[]; materials: Material[]; suppliers: Supplier[]; role: Role | null; partsEntry?: ProductParts;
  onEdit: () => void; onMove: () => void; onClose: () => void;
}) {
  const isProduct = article.__kind === "products";
  const [tab, setTab] = useState<"mouvements" | "nomenclature" | "pieces" | "infos">(isProduct ? "nomenclature" : "mouvements");
  const idField = isProduct ? "product_id" : "material_id";
  const history = moves.filter((m) => String(m[idField]) === article.id).sort((a, b) => (b.time ?? b.date).localeCompare(a.time ?? a.date));
  const p = article as Product & Material;
  const supplier = suppliers.find((s) => s.id === String(p.supplier_id));

  return (
    <Modal open onClose={onClose} title={article.name} wide
      footer={<>
        {role && CAN_EDIT_ARTICLES.includes(role) && <Button variant="secondary" onClick={onEdit}>Modifier</Button>}
        <Button onClick={onMove}><ArrowDownUp className="h-4 w-4" aria-hidden />Mouvement de stock</Button>
      </>}>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-stone-50 p-3 dark:bg-stone-800"><div className="text-xs text-stone-500">Stock</div><StockBadge stock={p.stock} min={p.min_stock} unit={p.unit} /></div>
        {isProduct && canSeeSalePrices(role) && <div className="rounded-lg bg-stone-50 p-3 dark:bg-stone-800"><div className="text-xs text-stone-500">Prix de vente</div><div className="font-semibold">{formatDzd(p.price)}</div></div>}
        {canSeeCosts(role) && <div className="rounded-lg bg-stone-50 p-3 dark:bg-stone-800"><div className="text-xs text-stone-500">{isProduct ? "Coût de revient" : "Coût d'achat"}</div><div className="font-semibold">{formatDzd(p.cost)}</div></div>}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        ...(isProduct ? [{ key: "nomenclature" as const, label: "Nomenclature", count: bom.filter((b) => String(b.product_id) === article.id).length }] : []),
        ...(isProduct ? [{ key: "pieces" as const, label: "Pièces", count: partsEntry?.parts.length ?? 0 }] : []),
        { key: "mouvements" as const, label: "Mouvements", count: history.length },
        { key: "infos" as const, label: "Informations" },
      ]} />
      {tab === "nomenclature" && isProduct && <BomEditor product={article} bom={bom} materials={materials} role={role} />}
      {tab === "pieces" && isProduct && <PartsPanel productId={article.id} entry={partsEntry} materials={materials} bom={bom} />}
      {tab === "mouvements" && (
        <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
          {history.length === 0 && <li className="py-6 text-center text-stone-500">Aucun mouvement enregistré.</li>}
          {history.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="w-24 text-stone-500">{formatDateFr(m.date)}</span>
              <span className="flex-1">{m.kind}{m.ref ? ` · ${m.ref}` : ""}{m.reason ? <span className="text-stone-500"> — {m.reason}</span> : null}</span>
              <span className={`tabular-nums font-medium ${m.qty < 0 ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>{m.qty > 0 ? "+" : ""}{fmtQty(m.qty, p.unit)}</span>
            </li>
          ))}
        </ul>
      )}
      {tab === "infos" && (
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {[
            ["Référence", p.ref], ["Code article", p.sku], ["Catégorie", p.category], ["Unité", p.unit],
            ["Seuil d'alerte", p.min_stock ? fmtQty(p.min_stock, p.unit) : ""],
            ["Dimensions", isProduct && (p.length_mm || p.height_mm) ? `${p.length_mm ?? "?"} × ${p.depth_mm ?? "?"} × ${p.height_mm ?? "?"} mm` : ""],
            ["Épaisseur", p.thickness ? `${p.thickness} mm` : ""], ["Format feuille", p.sheet_l ? `${p.sheet_l} × ${p.sheet_w} mm` : ""],
            ["Fournisseur", supplier?.name], ["Code-barres", p.barcode], ["Description", p.description],
          ].filter(([, v]) => v).map(([k, v]) => <div key={k as string}><dt className="text-stone-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
      )}
    </Modal>
  );
}

// ---------------- Page ----------------

export function ArticlesPage() {
  const { role } = useAuth();
  const products = useCollection<Product>("products");
  const materials = useCollection<Material>("materials");
  const moves = useCollection<StockMove>("stock_moves");
  const bom = useCollection<BomLine>("bom_hardware");
  const suppliers = useCollection<Supplier>(role && ["ADMIN", "LOGISTIQUE", "COMPTABILITE"].includes(role) ? "suppliers" : null);
  const [kind, setKind] = useState<ArticleKind>("products");
  const [lowOnly, setLowOnly] = useState(false);
  const [viewing, setViewing] = useState<Article | null>(null);
  const [editing, setEditing] = useState<Article | null | "new">(null);
  const [moving, setMoving] = useState<Article | null>(null);
  const canEdit = !!role && CAN_EDIT_ARTICLES.includes(role);
  const showCost = canSeeCosts(role);
  const showPrice = canSeeSalePrices(role);
  const bascule = useBascule();
  const costs = useCostMap(showCost);
  const parts = usePartsMap();

  const all = useMemo(() => ({
    products: products.items.map((p) => ({ ...p, cost: effectiveCost(p, costs), __kind: "products" as const })),
    materials: materials.items.map((m) => ({ ...m, cost: effectiveCost(m, costs), __kind: "materials" as const })),
  }), [products.items, materials.items, costs]);
  const lowCount = (k: ArticleKind) => all[k].filter((a) => stockLevel(a.stock, a.min_stock) !== "ok").length;
  const rows = all[kind].filter((a) => !lowOnly || stockLevel(a.stock, a.min_stock) !== "ok");
  const current = viewing ? all[viewing.__kind].find((a) => a.id === viewing.id) ?? viewing : null;

  const columns: Column<Article>[] = [
    { key: "name", header: kind === "products" ? "Produit" : "Matière", value: (a) => a.name,
      cell: (a) => <div><div className="font-medium">{a.name}</div><div className="text-xs text-stone-500">{[(a as Product).sku, a.ref].filter(Boolean).join(" · ")}</div></div> },
    { key: "category", header: "Catégorie", value: (a) => a.category, cell: (a) => a.category || "—", hideOnMobile: true },
    { key: "stock", header: "Stock", align: "right", value: (a) => Number(a.stock ?? 0), cell: (a) => <StockBadge stock={a.stock} min={a.min_stock} unit={(a as Material).unit} /> },
    { key: "min", header: "Seuil", align: "right", value: (a) => Number(a.min_stock ?? 0), cell: (a) => (a.min_stock ? fmtQty(a.min_stock) : "—"), hideOnMobile: true },
    ...(kind === "products" && showPrice ? [{ key: "price", header: "Prix", align: "right" as const, value: (a: Article) => Number((a as Product).price ?? 0), cell: (a: Article) => formatDzd((a as Product).price) }] : []),
    ...(showCost ? [{ key: "cost", header: "Coût", align: "right" as const, value: (a: Article) => Number(a.cost ?? 0), cell: (a: Article) => formatDzd(a.cost), hideOnMobile: true }] : []),
    ...(kind === "products" ? [{ key: "dims", header: "Dimensions (mm)", hideOnMobile: true, cell: (a: Article) => { const p = a as Product; return p.length_mm ? `${p.length_mm} × ${p.depth_mm ?? "?"} × ${p.height_mm ?? "?"}` : "—"; } }] : []),
  ];

  return (
    <>
      <PageHeader title="Articles & stock" description="Produits finis, matières, nomenclatures et mouvements"
        actions={canEdit && <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden />{kind === "products" ? "Nouveau produit" : "Nouvelle matière"}</Button>} />
      {(products.error || materials.error) && <div className="mb-4"><Alert tone="danger">{products.error ?? materials.error}</Alert></div>}
      <Tabs value={kind} onChange={(k) => { setKind(k); setLowOnly(false); }} tabs={[
        { key: "products", label: "Produits finis", count: all.products.length },
        { key: "materials", label: "Matières", count: all.materials.length },
      ]} />
      <DataTable exportName="articles" rows={rows} columns={columns} loading={kind === "products" ? products.loading : materials.loading}
        empty={kind === "products" ? "Aucun produit fini." : "Aucune matière."}
        onRowClick={setViewing} searchPlaceholder="Nom, référence, catégorie…"
        toolbar={
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
            Stock bas ou en rupture {lowCount(kind) > 0 && <Badge tone="warning">{lowCount(kind)}</Badge>}
          </label>
        } />
      {current && !moving && !editing && (
        <ArticleDetail article={current} moves={moves.items} bom={bom.items} materials={all.materials} partsEntry={parts.map.get(current.id)} suppliers={suppliers.items} role={role}
          onEdit={() => { setEditing(current); setViewing(null); }} onMove={() => setMoving(current)} onClose={() => setViewing(null)} />
      )}
      {moving && <StockMoveForm article={all[moving.__kind].find((a) => a.id === moving.id) ?? moving} onClose={() => setMoving(null)} />}
      {editing && (
        <ArticleForm kind={editing === "new" ? kind : editing.__kind} article={editing === "new" ? null : editing}
          suppliers={suppliers.items} showCost={showCost} costsMoved={!!bascule.costsMoved} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

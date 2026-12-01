import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Camera, PackageCheck, Plus, ScanLine } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { useCollection, useLines } from "../../data/store";
import { compressPhoto, createExpense, EXPENSE_CATEGORIES, loadAttachment, paySupplier, receivePurchase, supplierBalances, SUPPLIER_PAYMENT_METHODS } from "../../data/purchases";
import type { Expense, Material, Product, Purchase, PurchaseLine, Supplier, SupplierPayment } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, Tabs } from "../../components/Modal";
import { Alert, Badge, Button, Field, Input, PageHeader, Select } from "../../components/ui";
import { parseNumber } from "../../domain/business";
import { formatDateFr, formatDzd, localDate } from "../../domain/dates";
import { Stat } from "../sales/common";
import { QuickPurchase } from "./QuickPurchase";

const FINANCE = ["ADMIN", "COMPTABILITE"];

function PhotoView({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  useEffect(() => { loadAttachment(id).then(setSrc).catch(() => setSrc(null)); }, [id]);
  if (src === undefined) return <p className="text-sm text-stone-500">Chargement de la photo…</p>;
  if (!src) return <p className="text-sm text-stone-500">Photo indisponible.</p>;
  return <a href={src} target="_blank" rel="noopener"><img src={src} alt="Photo du bon" className="max-h-96 rounded border border-stone-300" /></a>;
}

function PurchaseDetail({ p, supplierName, materials, products, onClose }: { p: Purchase; supplierName: string; materials: Material[]; products: Product[]; onClose: () => void }) {
  const { user, role } = useAuth();
  const lines = useLines<PurchaseLine>("purchase_order_items", "purchase_order_id", p.id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = (l: PurchaseLine) => (l.material_id ? materials.find((m) => m.id === String(l.material_id))?.name : l.product_id ? products.find((x) => x.id === String(l.product_id))?.name : "") || l.description || "—";
  const receive = async () => {
    setBusy(true); setError(null);
    try { await receivePurchase(p, lines.items, user!.uid); } catch (e) { setError(authErrorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Bon d'achat ${p.number ?? ""}`} wide
      footer={!p.received && role && ["ADMIN", "LOGISTIQUE", "COMPTABILITE"].includes(role) ? <Button onClick={receive} disabled={busy || lines.loading}><PackageCheck className="h-4 w-4" aria-hidden />Réceptionner (entrée en stock)</Button> : undefined}>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Fournisseur" value={supplierName} />
        <Stat label="Total" value={formatDzd(p.total)} />
        <Stat label="Payé à l'achat" value={formatDzd(p.paid)} />
        <Stat label="Stock" value={p.received ? "Reçu" : "En attente"} tone={p.received ? "success" : "danger"} />
      </div>
      <p className="mb-3 text-sm text-stone-500">{formatDateFr(p.date)}{p.reference ? ` · réf. fournisseur ${p.reference}` : ""}{p.payment_method ? ` · ${p.payment_method}` : ""}</p>
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="py-1.5">Article</th><th className="py-1.5 text-right">Qté</th><th className="py-1.5 text-right">P.U.</th><th className="py-1.5 text-right">Montant</th></tr></thead>
        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
          {lines.items.map((l) => <tr key={l.id}><td className="py-1.5">{name(l)}</td><td className="py-1.5 text-right">{l.qty}</td><td className="py-1.5 text-right">{formatDzd(l.unit_price)}</td><td className="py-1.5 text-right">{formatDzd(l.qty * l.unit_price)}</td></tr>)}
        </tbody>
      </table>
      {p.photo_id && <div className="mt-4"><PhotoView id={p.photo_id} /></div>}
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Modal>
  );
}

function PaySupplierForm({ supplier, due, onClose }: { supplier: Supplier; due: number; onClose: () => void }) {
  const { user } = useAuth();
  const [d, setD] = useState({ amount: String(Math.max(due, 0)), method: "Espèces", date: localDate(), reference: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await paySupplier({ supplier_id: Number(supplier.id), purchase_order_id: null, amount: parseNumber(d.amount) ?? 0, method: d.method, date: d.date, reference: d.reference }, user!.uid); onClose(); }
    catch (e2) { setError(authErrorMessage(e2)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Payer ${supplier.name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="sp-form" disabled={busy}>Enregistrer</Button></>}>
      <p className="mb-3 text-sm">Reste dû : <strong>{formatDzd(due)}</strong></p>
      <form id="sp-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Montant (DA)" htmlFor="sp-a"><Input id="sp-a" inputMode="decimal" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} autoFocus /></Field>
        <Field label="Date" htmlFor="sp-d"><Input id="sp-d" type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></Field>
        <Field label="Mode" htmlFor="sp-m"><Select id="sp-m" value={d.method} onChange={(e) => setD({ ...d, method: e.target.value })}>{SUPPLIER_PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</Select></Field>
        <Field label="Référence" htmlFor="sp-r"><Input id="sp-r" value={d.reference} onChange={(e) => setD({ ...d, reference: e.target.value })} /></Field>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

function ExpenseForm({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const [d, setD] = useState({ date: localDate(), category: "Autre", amount: "", method: "Espèces", description: "" });
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await createExpense({ ...d, amount: parseNumber(d.amount) ?? 0, photo }, user!.uid); onClose(); }
    catch (e2) { setError(authErrorMessage(e2)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Nouvelle dépense"
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="ex-form" disabled={busy}>Enregistrer</Button></>}>
      <form id="ex-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Montant (DA)" htmlFor="ex-a"><Input id="ex-a" inputMode="decimal" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} autoFocus /></Field>
        <Field label="Date" htmlFor="ex-d"><Input id="ex-d" type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></Field>
        <Field label="Catégorie" htmlFor="ex-c"><Select id="ex-c" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Mode" htmlFor="ex-m"><Select id="ex-m" value={d.method} onChange={(e) => setD({ ...d, method: e.target.value })}>{SUPPLIER_PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Field label="Description" htmlFor="ex-desc"><Input id="ex-desc" value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field></div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm"><Camera className="h-4 w-4" aria-hidden />{photo ? "Photo ajoutée ✓" : "Photo du ticket (facultatif)"}
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await compressPhoto(f)); }} />
        </label>
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

export function PurchasesPage() {
  const { role } = useAuth();
  const isFinance = !!role && FINANCE.includes(role);
  const purchases = useCollection<Purchase>("purchase_orders");
  const suppliers = useCollection<Supplier>("suppliers");
  const materials = useCollection<Material>("materials");
  const products = useCollection<Product>("products");
  const payments = useCollection<SupplierPayment>("supplier_payments");
  const expenses = useCollection<Expense>(isFinance ? "expenses" : null);
  const [tab, setTab] = useState<"achats" | "fournisseurs" | "depenses">("achats");
  const [quick, setQuick] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [paying, setPaying] = useState<Supplier | null>(null);
  const [newExpense, setNewExpense] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const supName = (id?: number | null) => suppliers.items.find((s) => s.id === String(id))?.name ?? "—";
  const balances = useMemo(() => supplierBalances(purchases.items, payments.items), [purchases.items, payments.items]);
  const totalDue = [...balances.values()].reduce((t, v) => t + Math.max(v.due, 0), 0);
  const monthPurchases = purchases.items.filter((p) => (p.date ?? "").startsWith(month)).reduce((t, p) => t + Number(p.total ?? 0), 0);
  const monthExpenses = expenses.items.filter((e) => e.date.startsWith(month)).reduce((t, e) => t + Number(e.amount), 0);

  const pCols: Column<Purchase>[] = [
    { key: "number", header: "N°", value: (p) => p.number, cell: (p) => <span className="font-medium">{p.number}</span> },
    { key: "date", header: "Date", value: (p) => p.date, cell: (p) => formatDateFr(p.date) },
    { key: "supplier", header: "Fournisseur", value: (p) => supName(p.supplier_id), cell: (p) => supName(p.supplier_id) },
    { key: "ref", header: "Réf. fournisseur", value: (p) => p.reference, cell: (p) => p.reference || "—", hideOnMobile: true },
    { key: "stock", header: "Stock", value: (p) => (p.received ? "Reçu" : "En attente"), cell: (p) => <Badge tone={p.received ? "success" : "warning"}>{p.received ? "Reçu" : "En attente"}</Badge> },
    { key: "total", header: "Total", align: "right", value: (p) => Number(p.total ?? 0), cell: (p) => formatDzd(p.total) },
    { key: "rest", header: "Non payé", align: "right", hideOnMobile: true, value: (p) => Number(p.total ?? 0) - Number(p.paid ?? 0), cell: (p) => formatDzd(Number(p.total ?? 0) - Number(p.paid ?? 0)) },
  ];
  const sRows = suppliers.items.map((s) => ({ ...s, ...(balances.get(s.id) ?? { purchased: 0, paid: 0, due: 0 }) }));
  const sCols: Column<(typeof sRows)[number]>[] = [
    { key: "name", header: "Fournisseur", value: (s) => s.name, cell: (s) => <span className="font-medium">{s.name}</span> },
    { key: "purchased", header: "Achats", align: "right", value: (s) => s.purchased, cell: (s) => formatDzd(s.purchased) },
    { key: "paid", header: "Payé", align: "right", value: (s) => s.paid, cell: (s) => formatDzd(s.paid), hideOnMobile: true },
    { key: "due", header: "Reste dû", align: "right", value: (s) => s.due, cell: (s) => <span className={s.due > 0 ? "font-semibold text-red-600" : "text-stone-400"}>{formatDzd(s.due)}</span> },
  ];
  const eCols: Column<Expense>[] = [
    { key: "date", header: "Date", value: (e) => e.date, cell: (e) => formatDateFr(e.date) },
    { key: "category", header: "Catégorie", value: (e) => e.category, cell: (e) => e.category ?? "—" },
    { key: "desc", header: "Description", value: (e) => e.description, cell: (e) => e.description || "—", hideOnMobile: true },
    { key: "method", header: "Mode", value: (e) => e.method, cell: (e) => e.method ?? "—", hideOnMobile: true },
    { key: "amount", header: "Montant", align: "right", value: (e) => Number(e.amount), cell: (e) => <span className="font-medium">{formatDzd(e.amount)}</span> },
  ];
  const current = viewing ? purchases.items.find((p) => p.id === viewing) : null;

  return (
    <>
      <PageHeader title="Achats & dépenses" description="Bons d'achat fournisseurs, soldes fournisseurs, dépenses"
        actions={<Button onClick={() => setQuick(true)}><ScanLine className="h-4 w-4" aria-hidden />Bon d'achat rapide</Button>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Achats du mois" value={formatDzd(monthPurchases)} />
        <Stat label="Dû aux fournisseurs" value={formatDzd(totalDue)} tone={totalDue > 0 ? "danger" : undefined} />
        {isFinance && <Stat label="Dépenses du mois" value={formatDzd(monthExpenses)} />}
      </div>
      {done && <div className="mb-4"><Alert tone="info">Bon d'achat {done} enregistré.</Alert></div>}
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: "achats", label: "Bons d'achat", count: purchases.items.length },
        { key: "fournisseurs", label: "Soldes fournisseurs" },
        ...(isFinance ? [{ key: "depenses" as const, label: "Dépenses", count: expenses.items.length }] : []),
      ]} />
      {tab === "achats" && <DataTable rows={purchases.items} columns={pCols} loading={purchases.loading} empty="Aucun bon d'achat. Utilisez « Bon d'achat rapide »." onRowClick={(p) => setViewing(p.id)} initialSort={{ key: "date", dir: "desc" }} exportName="bons-achat" />}
      {tab === "fournisseurs" && <DataTable rows={sRows} columns={sCols} loading={suppliers.loading} empty="Aucun fournisseur." onRowClick={isFinance ? (s) => setPaying(s) : undefined} initialSort={{ key: "due", dir: "desc" }} exportName="soldes-fournisseurs" />}
      {tab === "depenses" && isFinance && (
        <DataTable rows={expenses.items.filter((e) => !month || e.date.startsWith(month))} columns={eCols} loading={expenses.loading} empty="Aucune dépense ce mois-ci." initialSort={{ key: "date", dir: "desc" }} exportName="depenses"
          toolbar={<><Input type="month" className="w-auto" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mois" /><Button variant="secondary" onClick={() => setNewExpense(true)}><Plus className="h-4 w-4" aria-hidden />Dépense</Button></>} />
      )}
      {quick && <QuickPurchase suppliers={suppliers.items} materials={materials.items} products={products.items} onClose={() => setQuick(false)} onSaved={setDone} />}
      {current && <PurchaseDetail p={current} supplierName={supName(current.supplier_id)} materials={materials.items} products={products.items} onClose={() => setViewing(null)} />}
      {paying && <PaySupplierForm supplier={paying} due={balances.get(paying.id)?.due ?? 0} onClose={() => setPaying(null)} />}
      {newExpense && <ExpenseForm onClose={() => setNewExpense(false)} />}
    </>
  );
}

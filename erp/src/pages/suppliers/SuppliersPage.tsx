import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { useCollection, saveDocConfirmed } from "../../data/store";
import type { Material, Supplier } from "../../data/types";
import { DataTable, type Column } from "../../components/DataTable";
import { Modal, TextArea } from "../../components/Modal";
import { Alert, Badge, Button, Field, Input, PageHeader } from "../../components/ui";
import { parseNumber } from "../../domain/business";

const EDITORS = ["ADMIN", "LOGISTIQUE", "COMPTABILITE"];

type Draft = Record<"name" | "contact" | "phone" | "email" | "address" | "nif" | "nis" | "rc" | "art" | "payment_terms_days" | "notes", string> & { active: boolean };

function SupplierForm({ supplier, materials, onClose }: { supplier: Supplier | null; materials: Material[]; onClose: () => void }) {
  const [d, setD] = useState<Draft>({
    name: supplier?.name ?? "", contact: supplier?.contact ?? "", phone: supplier?.phone ?? "", email: supplier?.email ?? "",
    address: supplier?.address ?? "", nif: supplier?.nif ?? "", nis: supplier?.nis ?? "", rc: supplier?.rc ?? "", art: supplier?.art ?? "",
    payment_terms_days: supplier?.payment_terms_days != null ? String(supplier.payment_terms_days) : "", notes: supplier?.notes ?? "",
    active: supplier?.active !== false,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Draft, v: string | boolean) => setD((x) => ({ ...x, [k]: v }));
  const supplied = supplier ? materials.filter((m) => String(m.supplier_id) === supplier.id) : [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (d.name.trim().length < 2) return setError("Le nom est obligatoire.");
    setBusy(true);
    setError(null);
    try {
      await saveDocConfirmed("suppliers", supplier?.id ?? null, { ...d, payment_terms_days: parseNumber(d.payment_terms_days) ?? 0 });
      onClose();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  const text = (k: keyof Draft, label: string, type = "text") => (
    <Field label={label} htmlFor={`s-${k}`}><Input id={`s-${k}`} type={type} value={d[k] as string} onChange={(e) => set(k, e.target.value)} /></Field>
  );

  return (
    <Modal open onClose={onClose} title={supplier ? `Modifier ${supplier.name}` : "Nouveau fournisseur"} wide
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="supplier-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <form id="supplier-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        {text("name", "Nom / raison sociale")}
        {text("contact", "Personne à contacter")}
        {text("phone", "Téléphone", "tel")}
        {text("email", "E-mail", "email")}
        <div className="sm:col-span-2">{text("address", "Adresse")}</div>
        {text("nif", "NIF")}{text("nis", "NIS")}{text("rc", "RC")}{text("art", "Article d'imposition (ART)")}
        {text("payment_terms_days", "Délai de paiement (jours)")}
        <div className="sm:col-span-2"><Field label="Notes" htmlFor="s-notes"><TextArea id="s-notes" rows={2} value={d.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.active} onChange={(e) => set("active", e.target.checked)} /> Fournisseur actif</label>
        {supplied.length > 0 && (
          <div className="sm:col-span-2 text-sm"><span className="text-stone-500">Matières fournies : </span>{supplied.map((m) => m.name).join(", ")}</div>
        )}
        {error && <div className="sm:col-span-2"><Alert tone="danger">{error}</Alert></div>}
      </form>
    </Modal>
  );
}

export function SuppliersPage() {
  const { role } = useAuth();
  const suppliers = useCollection<Supplier>("suppliers");
  const materials = useCollection<Material>("materials");
  const canEdit = !!role && EDITORS.includes(role);
  const [editing, setEditing] = useState<Supplier | null | "new">(null);

  const columns: Column<Supplier>[] = [
    { key: "name", header: "Fournisseur", value: (s) => s.name, cell: (s) => <div><div className="font-medium">{s.name}</div>{s.active === false && <Badge tone="danger">Inactif</Badge>}</div> },
    { key: "contact", header: "Contact", value: (s) => s.contact, cell: (s) => s.contact || "—", hideOnMobile: true },
    { key: "phone", header: "Téléphone", value: (s) => s.phone, cell: (s) => s.phone ? <a href={`tel:${s.phone}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{s.phone}</a> : "—" },
    { key: "materials", header: "Matières", align: "right", value: (s) => materials.items.filter((m) => String(m.supplier_id) === s.id).length, cell: (s) => materials.items.filter((m) => String(m.supplier_id) === s.id).length || "—", hideOnMobile: true },
  ];

  return (
    <>
      <PageHeader title="Fournisseurs" description="Fournisseurs et conditions d'achat"
        actions={canEdit && <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden />Nouveau fournisseur</Button>} />
      {suppliers.error && <div className="mb-4"><Alert tone="danger">{suppliers.error}</Alert></div>}
      <DataTable exportName="fournisseurs" rows={suppliers.items} columns={columns} loading={suppliers.loading}
        empty="Aucun fournisseur. Ajoutez-en un, puis rattachez-le à vos matières dans Articles & stock."
        onRowClick={canEdit ? setEditing : undefined} searchPlaceholder="Nom, contact, téléphone…" />
      {editing && <SupplierForm supplier={editing === "new" ? null : editing} materials={materials.items} onClose={() => setEditing(null)} />}
    </>
  );
}

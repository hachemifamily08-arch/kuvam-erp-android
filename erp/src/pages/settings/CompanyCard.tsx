// Informations de l'entreprise imprimées sur les devis, factures et bons.

import { useEffect, useState, type FormEvent } from "react";
import { doc, setDoc } from "firebase/firestore";
import { COMPANY_ID, db } from "../../firebase";
import { authErrorMessage } from "../../auth/AuthProvider";
import { clean, useDocument } from "../../data/store";
import type { Company } from "../../data/types";
import { Alert, Button, Card, Field, Input } from "../../components/ui";
import { parseNumber } from "../../domain/business";

const FIELDS: [keyof Company, string, string?][] = [
  ["name", "Raison sociale"], ["activity", "Activité", "Fabrication de meubles et décoration"],
  ["address", "Adresse"], ["phone", "Téléphone"], ["email", "E-mail"],
  ["nif", "NIF"], ["nis", "NIS"], ["rc", "RC"], ["art", "Article d'imposition (ART)"],
  ["rib", "RIB (bas des factures)"], ["invoice_footer", "Mention en bas des documents"],
];

export function CompanyCard() {
  const company = useDocument<Company>("companies", String(COMPANY_ID));
  const [d, setD] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = company.item;
    if (!c) return;
    setD(Object.fromEntries([...FIELDS.map(([k]) => [k, String(c[k] ?? "")]), ["tva_pct_default", String(c.tva_pct_default ?? 0)]]));
  }, [company.item]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!(d.name ?? "").trim()) return setMsg({ tone: "danger", text: "La raison sociale est obligatoire." });
    setBusy(true); setMsg(null);
    try {
      const data = clean({ ...Object.fromEntries(FIELDS.map(([k]) => [k, d[k] ?? ""])), tva_pct_default: parseNumber(d.tva_pct_default ?? "") ?? 0 });
      const p = setDoc(doc(db, "companies", String(COMPANY_ID)), data, { merge: true });
      if (navigator.onLine) await p; else p.catch(() => {});
      setMsg({ tone: "info", text: "Informations enregistrées." });
    } catch (e2) {
      setMsg({ tone: "danger", text: authErrorMessage(e2) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-6">
      <h2 className="font-semibold">Entreprise</h2>
      <p className="mb-4 text-sm text-stone-500">Ces informations apparaissent en en-tête des devis, factures et bons de livraison.</p>
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2" noValidate>
        {FIELDS.map(([k, label, ph]) => (
          <Field key={k} label={label} htmlFor={`co-${k}`}>
            <Input id={`co-${k}`} value={d[k] ?? ""} placeholder={ph} onChange={(e) => setD((x) => ({ ...x, [k]: e.target.value }))} />
          </Field>
        ))}
        <Field label="TVA par défaut (%)" htmlFor="co-tva" hint="0 si l'entreprise n'est pas assujettie à la TVA">
          <Input id="co-tva" inputMode="decimal" value={d.tva_pct_default ?? "0"} onChange={(e) => setD((x) => ({ ...x, tva_pct_default: e.target.value }))} />
        </Field>
        <div className="flex items-end"><Button type="submit" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></div>
        {msg && <div className="md:col-span-2"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      </form>
    </Card>
  );
}

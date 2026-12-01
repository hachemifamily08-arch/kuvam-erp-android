// Éléments partagés par les pages de ventes.

import { useMemo } from "react";
import { Printer } from "lucide-react";
import { useCollection, useDocument } from "../../data/store";
import type { Client, Company, Product } from "../../data/types";
import { COMPANY_ID } from "../../firebase";
import { Badge } from "../../components/ui";
import { statusTone } from "../../domain/sales";

export function useSalesRefs() {
  const clients = useCollection<Client>("clients");
  const products = useCollection<Product>("products");
  const company = useDocument<Company>("companies", String(COMPANY_ID));
  const clientById = useMemo(() => new Map(clients.items.map((c) => [c.id, c])), [clients.items]);
  const clientName = (id: number | string | null | undefined) =>
    id == null || id === "" ? "—" : clientById.get(String(id))?.name ?? `Client ${id}`;
  return { clients, products, company: company.item, clientById, clientName, defaultTva: Number(company.item?.tva_pct_default ?? 0) };
}

export function StatusBadge({ status }: { status?: string }) {
  return <Badge tone={statusTone(status)}>{status ?? "—"}</Badge>;
}

export type PrintKind = "devis" | "commande" | "bl" | "facture" | "avoir" | "vente";

export function printUrl(kind: PrintKind, id: string) {
  return `/imprimer/${kind}/${id}`;
}

/** Ouvre le document imprimable dans un nouvel onglet (Imprimer → Enregistrer en PDF). */
export function PrintButton({ kind, id, label = "Imprimer / PDF" }: { kind: PrintKind; id: string; label?: string }) {
  return (
    <a href={printUrl(kind, id)} target="_blank" rel="noopener"
      className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-900 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800">
      <Printer className="h-4 w-4" aria-hidden />{label}
    </a>
  );
}

export function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "danger" | "success" }) {
  return (
    <div className="rounded-lg bg-stone-50 p-3 dark:bg-stone-800">
      <div className="text-xs text-stone-500">{label}</div>
      <div className={tone === "danger" ? "font-semibold text-red-600" : tone === "success" ? "font-semibold text-emerald-700 dark:text-emerald-400" : "font-semibold"}>{value}</div>
    </div>
  );
}

export const SALES_ROLES = ["ADMIN", "COMMERCIAL", "VENTE_LIGNE"] as const;
export const INVOICE_ROLES = ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"] as const;
export const CREDIT_NOTE_ROLES = ["ADMIN", "COMMERCIAL", "COMPTABILITE"] as const;
export const PAYMENT_ROLES = ["ADMIN", "COMMERCIAL", "VENTE_LIGNE", "COMPTABILITE"] as const;
export const hasRole = (role: string | null | undefined, list: readonly string[]) => !!role && list.includes(role);

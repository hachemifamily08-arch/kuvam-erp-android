// Appels à l'API du Worker. Les erreurs arrivent avec un message en français prêt à afficher.

export class ApiError extends Error { constructor(msg: string, public status: number) { super(msg); } }

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
      headers: opts.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError("Pas de connexion internet.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/login") && !path.startsWith("/setup")) window.dispatchEvent(new Event("kuvam:logout"));
    throw new ApiError((data as { error?: string }).error ?? "Erreur inattendue.", res.status);
  }
  return data as T;
}

export type Role = "ADMIN" | "COMMERCIAL" | "COMPTABILITE" | "ATELIER";
export interface Me { id: number; email: string; name: string; role: Role }
export interface Client { id: number; name: string; kind: string; phone: string | null; email: string | null; city: string | null; address: string | null; notes: string | null; orders_count?: number; open_amount?: number }
export interface OrderLine { id?: number; label: string; qty: number; unit_price: number | null; variante_id?: number | null; product_id?: number | null; from_stock?: number }
export interface Order {
  id: number; number: string; client_id: number; client_name: string; client_phone?: string | null; client_city?: string | null;
  date: string; delivery_date: string | null; status: string; channel: string; payment: string; deposit: number | null; total: number | null;
  notes: string | null; lines_count?: number; lines?: OrderLine[]; plan_note?: string | null; planned_start?: string | null; planned_end?: string | null;
}
export interface CatalogueItem { variante_id: number; produit_id: number; produit: string; variante: string | null; sku: string | null; prix: number | null; stock: number; sur_commande: number }
export interface ShopOrder { id: number; reference: string; statut: string; statut_fr: string; client_nom: string; client_tel: string; wilaya_nom: string; commune_nom: string; type_livraison: string; total: number | null; tracking: string | null; tracking_statut: string | null; source: string | null; cree_le: string; articles: string | null }

export const ROLE_LABEL: Record<Role, string> = { ADMIN: "Patron", COMMERCIAL: "Commercial", COMPTABILITE: "Comptabilité", ATELIER: "Atelier" };
export const ORDER_STATUSES = ["Nouvelle", "Confirmée", "En attente", "En attente matière", "Planifiée", "En fabrication", "Prête", "Livrée", "Annulée"];
export const CHANNELS = ["Direct", "Facebook/Instagram", "Site web", "Revendeur"];
export const PAYMENTS = ["À la livraison", "Espèces", "Virement", "Chèque"];
export const CLIENT_KINDS = ["Particulier", "Revendeur", "Entreprise"];

export const dzd = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n).toLocaleString("fr-FR").replace(/ | /g, " ")} DA`);
export const dateFr = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
export const todayDz = () => new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
export const canWrite = (r: Role) => r === "ADMIN" || r === "COMMERCIAL";
export const seesMoney = (r: Role) => r !== "ATELIER";

export interface Workstation { id: number; name: string; capacity: number; position: number; active: number; load_min?: number; busy_until?: string | null }
export interface Material { id: number; name: string; unit: string; stock: number; min_stock: number; cost: number | null; supplier: string | null; active: number; reserved: number }
export interface BomRow { material_id: number; qty: number; material_name?: string; unit?: string }
export interface RouteRow { step_name: string; workstation_id: number; setup_min: number; minutes_per_unit: number; workstation_name?: string }
export interface Product { id: number; name: string; variante_id: number | null; finished_stock: number; price: number | null; active: number; bom: BomRow[]; routing: RouteRow[] }
export interface Task {
  id: number; order_id: number; order_number: string; client_name: string; delivery_date: string | null; step_name: string; line_label: string | null;
  workstation_id: number; workstation_name: string; lane: number; qty: number; duration_min: number; planned_start: string; planned_end: string;
  status: "Planifiée" | "En cours" | "Faite"; worker: string | null; started_at: string | null; done_at: string | null;
}
export interface PlanResult { status: string; note: string; shortages?: { name: string; unit: string; missing: number }[] }
export const dtFr = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}` : "—");
export const hours = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}` : `${min} min`);

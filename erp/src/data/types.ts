// Types des collections Firestore existantes (noms de champs de l'ancien système, conservés).
// Les identifiants de liaison (client_id, product_id...) sont des nombres, les identifiants de documents des chaînes.

export interface WithId { id: string }

export interface Client extends WithId {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  type?: "Gros" | "Détail";
  credit_limit?: number | null;
  payment_terms_days?: number;
  nif?: string; nis?: string; rc?: string; art?: string;
  notes?: string;
  active?: boolean;
  company_id?: number;
}

export interface Supplier extends WithId {
  name: string;
  contact?: string;
  phone?: string;
  email?: string;
  address?: string;
  nif?: string; nis?: string; rc?: string; art?: string;
  payment_terms_days?: number;
  notes?: string;
  active?: boolean;
  company_id?: number;
}

/** Produit fini (collection products). */
export interface Product extends WithId {
  name: string;
  sku?: string;
  ref?: string;
  category?: string;
  description?: string;
  price?: number;
  cost?: number;
  stock?: number;
  min_stock?: number;
  tva_pct?: number;
  length_mm?: number; depth_mm?: number; height_mm?: number;
  active?: boolean;
  company_id?: number;
}

/** Matière (collection materials). */
export interface Material extends WithId {
  name: string;
  ref?: string;
  category?: string;
  unit?: string;
  cost?: number;
  stock?: number;
  min_stock?: number;
  thickness?: number;
  sheet_l?: number; sheet_w?: number;
  barcode?: string;
  supplier_id?: number | null;
  active?: boolean;
  company_id?: number;
}

export interface StockMove extends WithId {
  kind: string;
  qty: number;
  date: string;
  time?: string;
  ref?: string;
  unit_cost?: number | null;
  material_id?: number;
  product_id?: number;
  user_id?: string;
  reason?: string;
  company_id?: number;
}

export interface BomLine extends WithId {
  product_id: number;
  material_id: number;
  qty: number;
}

export interface Worker extends WithId {
  name: string;
  code?: string;
  poste?: string;
  phone?: string;
  daily_rate?: number;
  active?: number | boolean;
  company_id?: number;
}

export interface Attendance extends WithId {
  worker_id: number;
  date: string;
  check_in: string;
  check_out?: string | null;
  source?: string;
  company_id?: number;
}

export interface OrderLite extends WithId {
  number?: string;
  client_id?: number;
  date?: string;
  status?: string;
  total?: number;
  total_ht?: number;
}

export interface InvoiceLite extends WithId {
  number?: string;
  client_id?: number;
  date?: string;
  status?: string;
  total_ttc?: number;
  paid?: number;
  order_id?: number;
}

export type ArticleKind = "products" | "materials";

// ---------------- Ventes (étape 4) ----------------

/** Ligne commune aux devis, commandes, factures, avoirs et ventes détail. */
export interface DocLine extends WithId {
  product_id?: number | null;
  description?: string;
  qty: number;
  unit_price: number;
  discount_pct?: number;
  position?: number;
  quote_id?: number; order_id?: number; invoice_id?: number; credit_note_id?: number; sale_id?: number;
}

export interface Quote extends WithId {
  number?: string;
  client_id?: number | null;
  date?: string;
  valid_until?: string;
  status?: string;
  discount_pct?: number; tva_pct?: number; tva?: number;
  total_ht?: number; total?: number;
  notes?: string;
  order_id?: number | null;
  company_id?: number;
}

export interface Order extends WithId {
  number?: string;
  client_id?: number | null;
  date?: string;
  delivery_date?: string;
  status?: string;
  payment?: string;
  channel?: string;
  discount_pct?: number; tva_pct?: number; tva?: number;
  total_ht?: number; total?: number;
  notes?: string;
  quote_id?: number | null;
  sale_id?: number | null;
  invoice_id?: number | null;
  stock_out?: boolean;
  delivered_at?: string;
  produced?: boolean;
  produced_at?: string;
  company_id?: number;
}

export interface Invoice extends WithId {
  number?: string;
  client_id?: number | null;
  order_id?: number | null;
  date?: string;
  due_date?: string;
  status?: string;
  discount_pct?: number; tva_pct?: number; tva?: number;
  total_ht?: number; total_ttc?: number; timbre?: number;
  paid?: number;
  notes?: string;
  validated_at?: string;
  cancelled_at?: string;
  cancel_reason?: string;
  credit_note_id?: number | null;
  company_id?: number;
}

export interface Payment extends WithId {
  number?: string;
  invoice_id?: number | null;
  client_id?: number | null;
  sale_id?: number | null;
  shipment_id?: number | null;
  amount: number;
  method?: string;
  date: string;
  reference?: string;
  notes?: string;
  user_id?: string;
  company_id?: number;
}

export interface CreditNote extends WithId {
  number?: string;
  invoice_id?: number;
  client_id?: number | null;
  date?: string;
  reason?: string;
  total_ht?: number; tva?: number; total_ttc?: number;
  user_id?: string;
  company_id?: number;
}

export interface Company extends WithId {
  name?: string;
  activity?: string;
  address?: string;
  phone?: string;
  email?: string;
  nif?: string; nis?: string; rc?: string; art?: string;
  rib?: string;
  tva_pct_default?: number;
  invoice_footer?: string;
}

// ---------------- Ventes détail, livraisons, fabrication (étape 4) ----------------

export interface Sale extends WithId {
  number?: string;
  date?: string;
  channel?: string;
  client_id?: number | null;
  customer_name?: string;
  customer_phone?: string;
  wilaya?: string;
  commune?: string;
  address?: string;
  total?: number;
  delivery_fee?: number;
  paid?: number;
  payment?: string;
  status?: string;
  cancelled?: boolean;
  cancelled_at?: string;
  cancel_reason?: string;
  notes?: string;
  shipment_id?: number | null;
  user_id?: string;
  company_id?: number;
}

export interface Carrier extends WithId {
  name: string;
  phone?: string;
  tracking_url?: string;
  active?: boolean;
  company_id?: number;
}

export interface Shipment extends WithId {
  sale_id?: number | null;
  order_id?: number | null;
  carrier_id?: number | null;
  tracking?: string;
  status?: string;
  cod_amount?: number;
  delivery_fee?: number;
  collected?: number;
  shipped_at?: string;
  delivered_at?: string;
  returned_at?: string;
  remitted_at?: string;
  notes?: string;
  wilaya?: string;
  customer_name?: string;
  customer_phone?: string;
  created_at?: string;
  company_id?: number;
}

export interface Workstation extends WithId {
  name: string;
  hourly_cost?: number;
  company_id?: number;
}

export interface ProcessStep extends WithId {
  product_id: number;
  position: number;
  name: string;
  minutes?: number;
  workstation_id?: number | null;
}

export interface Task extends WithId {
  order_id?: number;
  order_number?: string;
  product_id?: number;
  product_name?: string;
  qty?: number;
  position?: number;
  step_name?: string;
  status?: string;
  worker_id?: number | null;
  planned_date?: string | null; // jour prévu (AAAA-MM-JJ) dans le planning de l'ouvrier
  started?: string | null;
  done?: string | null;
  assigned_ts?: number | null; // moment (ms) où la tâche a été attribuée : sert aux alertes
  started_ts?: number | null;
  done_ts?: number | null;
  company_id?: number;
}

// ---------------- Achats et dépenses (étape 5) ----------------

export interface Purchase extends WithId {
  number?: string;
  supplier_id?: number | null;
  date?: string;
  reference?: string; // n° de facture / bon du fournisseur
  total?: number;
  paid?: number;
  payment_method?: string;
  received?: boolean;
  photo_id?: string | null;
  notes?: string;
  user_id?: string;
  company_id?: number;
}

export interface PurchaseLine extends WithId {
  purchase_order_id: number;
  material_id?: number | null;
  product_id?: number | null;
  description?: string;
  qty: number;
  unit_price: number;
  position?: number;
}

export interface SupplierPayment extends WithId {
  supplier_id?: number | null;
  purchase_order_id?: number | null;
  amount: number;
  method?: string;
  date: string;
  reference?: string;
  user_id?: string;
  company_id?: number;
}

export interface Expense extends WithId {
  number?: string;
  date: string;
  category?: string;
  amount: number;
  method?: string;
  description?: string;
  photo_id?: string | null;
  user_id?: string;
  company_id?: number;
}

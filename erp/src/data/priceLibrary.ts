// Bibliothèque de prix des matières : chaque prix relevé sur un bon est gardé avec sa date et son fournisseur,
// le dernier prix devient le coût de la matière (collection réservée product_costs).

import { doc, writeBatch } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { nextId } from "./device";
import { clean, commitBatch } from "./store";
import { logAction } from "./audit";
import type { WithId } from "./types";

export interface MaterialPrice extends WithId {
  material_id: number;
  name?: string;
  unit?: string;
  price: number;
  date: string;
  supplier?: string;
  reference?: string;
  source?: string;
  user_id?: string;
}

export interface ScanLineToSave {
  /** Matière existante, ou null pour en créer une. */
  material_id: string | null;
  name: string;
  unit: string;
  price: number;
}

/** Enregistre les prix relevés : crée les matières nouvelles, met à jour le coût, garde l'historique. */
export async function saveScannedPrices(lines: ScanLineToSave[], ctx: { date: string; supplier: string; reference: string; uid: string }): Promise<{ created: number; updated: number }> {
  const ok = lines.filter((l) => l.name.trim() && l.price > 0);
  if (ok.length === 0) throw new Error("Aucune ligne valide à enregistrer.");
  const batch = writeBatch(db);
  let created = 0, updated = 0;
  for (const l of ok) {
    let id = l.material_id;
    if (!id) {
      id = nextId();
      created++;
      batch.set(doc(db, "materials", id), clean({ name: l.name, unit: l.unit, stock: 0, active: true, company_id: COMPANY_ID }));
    } else {
      updated++;
    }
    batch.set(doc(db, "product_costs", id), { cost: l.price, kind: "materials", company_id: COMPANY_ID }, { merge: true });
    batch.set(doc(db, "material_prices", nextId()), clean({
      material_id: Number(id), name: l.name, unit: l.unit, price: l.price, date: ctx.date,
      supplier: ctx.supplier, reference: ctx.reference, source: "scan", user_id: ctx.uid, company_id: COMPANY_ID,
    }));
  }
  await commitBatch(batch);
  logAction(ctx.uid, "prix_scannes", "material_prices", "*", { count: ok.length, created });
  return { created, updated };
}

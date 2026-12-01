// Listes de pièces des meubles : un document par produit (collection product_parts).

import { doc, setDoc, writeBatch } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { nextId } from "./device";
import { commitBatch, useCollection } from "./store";
import { localDateTime } from "../domain/dates";
import type { Part } from "../domain/parts";
import type { BomLine } from "./types";

export interface ProductParts {
  id: string; // = identifiant du produit
  product_id: number;
  parts: Part[];
  source_file?: string;
  imported_at?: string;
  imported_by?: string;
  company_id?: number;
}

export function usePartsMap(): { map: Map<string, ProductParts>; loading: boolean } {
  const q = useCollection<ProductParts>("product_parts");
  return { map: new Map(q.items.map((p) => [p.id, p])), loading: q.loading };
}

export async function saveParts(productId: string, parts: Part[], sourceFile: string, uid: string) {
  const p = setDoc(doc(db, "product_parts", productId), {
    product_id: Number(productId), parts, source_file: sourceFile, imported_at: localDateTime(), imported_by: uid, company_id: COMPANY_ID,
  });
  if (navigator.onLine) await p; else p.catch((e) => console.error(e));
}

/** Met à jour la nomenclature du produit : une ligne par matière (quantité remplacée). */
export async function applyToBom(productId: string, lines: { material_id: string; qty: number }[], bom: BomLine[]) {
  const batch = writeBatch(db);
  for (const l of lines) {
    if (!l.material_id || !(l.qty > 0)) continue;
    const existing = bom.find((b) => String(b.product_id) === productId && String(b.material_id) === l.material_id);
    if (existing) batch.update(doc(db, "bom_hardware", existing.id), { qty: l.qty });
    else batch.set(doc(db, "bom_hardware", nextId()), { product_id: Number(productId), material_id: Number(l.material_id), qty: l.qty, company_id: COMPANY_ID });
  }
  await commitBatch(batch);
}

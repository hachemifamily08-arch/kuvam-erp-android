// Lecture en temps réel et écriture des collections Firestore.

import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, increment, onSnapshot, query, setDoc, updateDoc, where, writeBatch, type WriteBatch } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { authErrorMessage } from "../auth/AuthProvider";
import { nextId } from "./device";
import { localDate, localDateTime } from "../domain/dates";
import type { ArticleKind, WithId } from "./types";

export interface CollectionState<T> {
  items: T[];
  loading: boolean;
  error: string | null;
  /** Données venant du cache local (appareil hors ligne ou pas encore synchronisé). */
  fromCache: boolean;
}

/** Abonnement temps réel à une collection (fonctionne aussi hors ligne, à partir du cache).
 *  Seuls les documents de l'entreprise courante sont gardés (company_id absent = gardé). */
export function useCollection<T extends WithId>(name: string | null): CollectionState<T> {
  const [state, setState] = useState<CollectionState<T>>({ items: [], loading: true, error: null, fromCache: false });
  useEffect(() => {
    if (!name) {
      setState({ items: [], loading: false, error: null, fromCache: false });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      collection(db, name),
      { includeMetadataChanges: true },
      (snap) =>
        setState({
          items: snap.docs
            .map((d) => ({ ...(d.data() as Omit<T, "id">), id: d.id }) as T)
            .filter((x) => {
              const c = (x as unknown as { company_id?: unknown }).company_id;
              return c === undefined || c === null || Number(c) === COMPANY_ID;
            }),
          loading: false,
          error: null,
          fromCache: snap.metadata.fromCache,
        }),
      (e) => setState({ items: [], loading: false, error: authErrorMessage(e), fromCache: false }),
    );
  }, [name]);
  return state;
}

/** Retire les champs vides pour ne pas écrire de "undefined" (refusé par Firestore). */
export function clean<T extends Record<string, unknown>>(data: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (typeof v === "string") out[k] = v.trim();
    else out[k] = v;
  }
  return out as Partial<T>;
}

/** Création (nouvel identifiant de poste) ou modification d'un document. Les écritures partent dès que le réseau le permet. */
export function saveDoc(name: string, id: string | null, data: Record<string, unknown>): string {
  const docId = id ?? nextId();
  const payload = clean(id ? data : { ...data, company_id: COMPANY_ID });
  const ref = doc(db, name, docId);
  const p = id ? updateDoc(ref, payload) : setDoc(ref, payload);
  p.catch((e) => console.error(`[Kuvam] écriture ${name}/${docId} refusée :`, e));
  return docId;
}

/** Variante qui attend la confirmation du serveur (ou échoue) — pour afficher une erreur de droits. */
export async function saveDocConfirmed(name: string, id: string | null, data: Record<string, unknown>): Promise<string> {
  const docId = id ?? nextId();
  const payload = clean(id ? data : { ...data, company_id: COMPANY_ID });
  const ref = doc(db, name, docId);
  if (navigator.onLine) {
    await (id ? updateDoc(ref, payload) : setDoc(ref, payload));
  } else {
    (id ? updateDoc(ref, payload) : setDoc(ref, payload)).catch((e) => console.error(e));
  }
  return docId;
}

export async function removeDoc(name: string, id: string) {
  await deleteDoc(doc(db, name, id));
}

/** Envoie une écriture groupée : attend la confirmation en ligne, part plus tard hors ligne. */
export async function commitBatch(batch: WriteBatch): Promise<void> {
  const p = batch.commit();
  if (navigator.onLine) await p;
  else p.catch((e) => console.error("[Kuvam] écriture groupée refusée :", e));
}

export interface StockMoveInput {
  kind: ArticleKind;
  articleId: string;
  qty: number; // signée : + entrée, - sortie
  label: string; // "Entrée", "Sortie", "Ajustement", "Stock initial", "Vente", "Livraison"...
  ref?: string;
  unitCost?: number | null;
  reason?: string;
  uid: string;
}

/** Ajoute un mouvement de stock à une écriture groupée (ligne stock_moves + increment du stock). */
export function addStockMove(batch: WriteBatch, input: StockMoveInput): string {
  if (!Number.isFinite(input.qty) || input.qty === 0) throw new Error("Quantité invalide.");
  const id = nextId();
  batch.set(doc(db, "stock_moves", id), clean({
    kind: input.label,
    qty: input.qty,
    date: localDate(),
    time: localDateTime(),
    ref: input.ref ?? "",
    unit_cost: input.unitCost ?? null,
    reason: input.reason,
    [input.kind === "materials" ? "material_id" : "product_id"]: Number(input.articleId),
    user_id: input.uid,
    company_id: COMPANY_ID,
  }));
  batch.update(doc(db, input.kind, input.articleId), { stock: increment(input.qty) });
  return id;
}

/**
 * Mouvement de stock : une ligne dans stock_moves + mise à jour du champ stock de l'article,
 * dans une seule écriture groupée (fonctionne hors ligne).
 */
export async function recordStockMove(input: StockMoveInput) {
  const batch = writeBatch(db);
  const id = addStockMove(batch, input);
  await commitBatch(batch);
  return id;
}

/** Nouveau code employé au format de l'ancien système (OUV-1234), sans doublon. */
export function newWorkerCode(existing: string[]): string {
  const used = new Set(existing);
  for (let i = 0; i < 1000; i++) {
    const code = `OUV-${String(Math.floor(1000 + Math.random() * 9000))}`;
    if (!used.has(code)) return code;
  }
  return `OUV-${Date.now() % 100000}`;
}

/** Lignes d'un document (devis, commande, facture…) en temps réel. */
export function useLines<T extends WithId>(col: string, fk: string, docId: string | null): CollectionState<T> {
  const [state, setState] = useState<CollectionState<T>>({ items: [], loading: true, error: null, fromCache: false });
  useEffect(() => {
    if (!docId) {
      setState({ items: [], loading: false, error: null, fromCache: false });
      return;
    }
    return onSnapshot(
      query(collection(db, col), where(fk, "==", Number(docId))),
      (snap) => setState({
        items: snap.docs
          .map((d) => ({ ...(d.data() as Omit<T, "id">), id: d.id }) as T)
          .sort((a, b) => (Number((a as { position?: number }).position ?? 0) - Number((b as { position?: number }).position ?? 0)) || a.id.localeCompare(b.id, "fr", { numeric: true })),
        loading: false, error: null, fromCache: snap.metadata.fromCache,
      }),
      (e) => setState({ items: [], loading: false, error: authErrorMessage(e), fromCache: false }),
    );
  }, [col, fk, docId]);
  return state;
}

/** Document unique en temps réel (ex. companies/1). */
export function useDocument<T extends WithId>(col: string, id: string | null): { item: T | null; loading: boolean; error: string | null } {
  const [state, setState] = useState<{ item: T | null; loading: boolean; error: string | null }>({ item: null, loading: true, error: null });
  useEffect(() => {
    if (!id) {
      setState({ item: null, loading: false, error: null });
      return;
    }
    return onSnapshot(
      doc(db, col, id),
      (snap) => setState({ item: snap.exists() ? ({ ...(snap.data() as Omit<T, "id">), id: snap.id } as T) : null, loading: false, error: null }),
      (e) => setState({ item: null, loading: false, error: authErrorMessage(e) }),
    );
  }, [col, id]);
  return state;
}

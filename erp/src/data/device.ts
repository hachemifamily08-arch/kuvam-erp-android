// Enregistrement du poste (PC, téléphone) dans la collection "devices"
// et attribution des identifiants et numéros de documents, même hors ligne.

import { collection, doc, getDoc, getDocsFromServer, runTransaction, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { deviceLetter, makeDocNumber, makeId, seqKey, type DocKind } from "../domain/ids";
import { localDate, localYear } from "../domain/dates";

export interface LocalDevice {
  no: number;
  letter: string;
  name: string;
}

const KEY_DEVICE = "kuvam.device.v1";
const KEY_CTR = "kuvam.ctr.v1";
const KEY_SEQ = "kuvam.seq.v1";

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function getLocalDevice(): LocalDevice | null {
  const d = read<LocalDevice | null>(KEY_DEVICE, null);
  return d && Number.isInteger(d.no) && d.no > 0 ? d : null;
}

export function guessDeviceType(): "telephone" | "ordinateur" {
  return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? "telephone" : "ordinateur";
}

/**
 * Enregistre ce navigateur comme nouveau poste. Nécessite une connexion Internet
 * (une seule fois) pour obtenir un numéro de poste unique.
 */
export async function registerDevice(name: string, uid: string): Promise<LocalDevice> {
  if (!navigator.onLine) throw new Error("Une connexion Internet est nécessaire pour enregistrer ce poste (une seule fois).");
  for (let attempt = 0; attempt < 5; attempt++) {
    const snap = await getDocsFromServer(collection(db, "devices"));
    const used = snap.docs.map((d) => Number(d.id)).filter((n) => Number.isInteger(n) && n > 0);
    const no = (used.length ? Math.max(...used) : 0) + 1 + attempt;
    const letter = deviceLetter(no);
    const ref = doc(db, "devices", String(no));
    const ok = await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) return false;
      tx.set(ref, {
        name: name.trim() || `Poste ${letter}`,
        letter,
        date: localDate(),
        type: guessDeviceType(),
        app: "erp-web",
        ctr: 0,
        seq: {},
        registered_by: uid,
      });
      return true;
    });
    if (ok) {
      const device = { no, letter, name: name.trim() || `Poste ${letter}` };
      write(KEY_DEVICE, device);
      write(KEY_CTR, 0);
      write(KEY_SEQ, {});
      return device;
    }
  }
  throw new Error("Impossible d'obtenir un numéro de poste. Réessayez dans un instant.");
}

/** Au démarrage : reprend les compteurs enregistrés en ligne s'ils sont plus avancés (ex. après un nettoyage du navigateur). */
export async function syncDeviceCounters(): Promise<void> {
  const d = getLocalDevice();
  if (!d) return;
  try {
    const snap = await getDoc(doc(db, "devices", String(d.no)));
    if (!snap.exists()) return;
    const data = snap.data() as { ctr?: number; seq?: Record<string, number> };
    const ctr = Math.max(read<number>(KEY_CTR, 0), Number(data.ctr ?? 0));
    write(KEY_CTR, ctr);
    const seq = read<Record<string, number>>(KEY_SEQ, {});
    for (const [k, v] of Object.entries(data.seq ?? {})) seq[k] = Math.max(seq[k] ?? 0, Number(v) || 0);
    write(KEY_SEQ, seq);
  } catch {
    // Hors ligne : on garde les compteurs locaux.
  }
}

function requireDevice(): LocalDevice {
  const d = getLocalDevice();
  if (!d) throw new Error("Ce poste n'est pas encore enregistré.");
  return d;
}

/** Nouvel identifiant de document (ex. "4000000012"). Fonctionne hors ligne. */
export function nextId(): string {
  const d = requireDevice();
  const ctr = read<number>(KEY_CTR, 0) + 1;
  write(KEY_CTR, ctr);
  // Copie du compteur en ligne, envoyée automatiquement à la reconnexion.
  updateDoc(doc(db, "devices", String(d.no)), { ctr }).catch(() => {});
  return makeId(d.no, ctr);
}

/** Nouveau numéro de document (ex. "FA26-D0003"). Fonctionne hors ligne. */
export function nextDocNumber(kind: DocKind, date: Date = new Date()): string {
  const d = requireDevice();
  const year = localYear(date);
  const key = seqKey(kind, year);
  const seq = read<Record<string, number>>(KEY_SEQ, {});
  const value = (seq[key] ?? 0) + 1;
  seq[key] = value;
  write(KEY_SEQ, seq);
  updateDoc(doc(db, "devices", String(d.no)), { [`seq.${key}`]: value }).catch(() => {});
  return makeDocNumber(kind, year, d.letter, value);
}

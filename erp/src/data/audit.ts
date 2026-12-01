// Journal des actions sensibles (collection "audit_log", ajout uniquement).

import { doc, setDoc } from "firebase/firestore";
import { COMPANY_ID, db } from "../firebase";
import { localDateTime } from "../domain/dates";
import { getLocalDevice, nextId } from "./device";

export function logAction(uid: string, action: string, entity: string, entityId: string, details?: unknown) {
  const device = getLocalDevice();
  const id = device ? nextId() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // Pas d'attente : l'écriture part dès que le réseau le permet.
  setDoc(doc(db, "audit_log", id), {
    uid,
    action,
    entity,
    entity_id: entityId,
    details: details === undefined ? null : JSON.parse(JSON.stringify(details)),
    time: localDateTime(),
    device: device?.letter ?? null,
    company_id: COMPANY_ID,
  }).catch(() => {});
}

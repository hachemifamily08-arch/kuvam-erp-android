// Comptes de l'ERP : collection "members/{uid}" liée à Firebase Authentication.

import { deleteApp, initializeApp } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth, signOut } from "firebase/auth";
import { collection, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { COMPANY_ID, db, firebaseConfig } from "../firebase";
import type { Role } from "../auth/roles";
import { normalizeUsername, usernameToEmail } from "../auth/username";
import { localDateTime } from "../domain/dates";
import { logAction } from "./audit";

export interface Member {
  uid: string;
  username: string;
  name: string;
  role: Role;
  company_id: number;
  worker_id: number | null;
  active: boolean;
  created_at?: string;
  created_by?: string;
}

export function subscribeMembers(cb: (members: Member[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, "members"), orderBy("username")),
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as Omit<Member, "uid">), uid: d.id }))),
    onError,
  );
}

/**
 * Crée un compte de connexion et sa fiche "members".
 * On passe par une seconde instance Firebase pour que l'administrateur reste connecté.
 */
export async function createMember(input: { username: string; name: string; password: string; role: Role; worker_id: number | null }, adminUid: string) {
  if (!navigator.onLine) throw new Error("Une connexion Internet est nécessaire pour créer un compte.");
  const username = normalizeUsername(input.username);
  const secondary = initializeApp(firebaseConfig, `creation-${Date.now()}`);
  try {
    const secondaryAuth = getAuth(secondary);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, usernameToEmail(username), input.password);
    const member: Omit<Member, "uid"> = {
      username,
      name: input.name.trim() || username,
      role: input.role,
      company_id: COMPANY_ID,
      worker_id: input.worker_id,
      active: true,
      created_at: localDateTime(),
      created_by: adminUid,
    };
    await setDoc(doc(db, "members", cred.user.uid), member);
    await signOut(secondaryAuth);
    logAction(adminUid, "member.create", "members", cred.user.uid, { username, role: input.role });
    return cred.user.uid;
  } finally {
    await deleteApp(secondary);
  }
}

export async function updateMember(uid: string, changes: Partial<Pick<Member, "role" | "active" | "name" | "worker_id">>, adminUid: string) {
  await updateDoc(doc(db, "members", uid), changes);
  logAction(adminUid, "member.update", "members", uid, changes);
}

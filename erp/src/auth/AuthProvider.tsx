import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, updatePassword, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { auth, db, firebaseConfigMissing } from "../firebase";
import { isRole, type Role } from "./roles";
import { usernameToEmail } from "./username";
import type { Member } from "../data/members";
import { syncDeviceCounters } from "../data/device";

export type AuthStatus = "loading" | "signedOut" | "noMember" | "inactive" | "ready" | "error";

interface AuthState {
  status: AuthStatus;
  user: User | null;
  member: Member | null;
  role: Role | null;
  error: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function authErrorMessage(e: unknown): string {
  if (e instanceof FirebaseError) {
    switch (e.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
      case "auth/invalid-email":
        return "Identifiant ou mot de passe incorrect.";
      case "auth/too-many-requests":
        return "Trop d'essais. Patientez quelques minutes puis réessayez.";
      case "auth/network-request-failed":
        return "Pas de connexion Internet. La première connexion sur un appareil nécessite Internet.";
      case "auth/user-disabled":
        return "Ce compte est désactivé.";
      case "auth/email-already-in-use":
        return "Cet identifiant est déjà utilisé.";
      case "auth/weak-password":
        return "Mot de passe trop faible (8 caractères minimum).";
      case "auth/requires-recent-login":
        return "Pour des raisons de sécurité, déconnectez-vous puis reconnectez-vous avant de changer le mot de passe.";
      case "auth/operation-not-allowed":
        return "La connexion par identifiant et mot de passe n'est pas activée dans la console Firebase.";
      case "permission-denied":
        return "Accès refusé par les règles de sécurité.";
      default:
        return `Erreur : ${e.code}`;
    }
  }
  return e instanceof Error ? e.message : String(e);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [status, setStatus] = useState<AuthStatus>(firebaseConfigMissing ? "signedOut" : "loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (firebaseConfigMissing) return;
    let unsubMember: (() => void) | undefined;
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      unsubMember?.();
      setUser(u);
      setMember(null);
      setError(null);
      if (!u) {
        setStatus("signedOut");
        return;
      }
      setStatus("loading");
      unsubMember = onSnapshot(
        doc(db, "members", u.uid),
        (snap) => {
          if (!snap.exists()) {
            // Hors ligne et jamais chargée : on attend la synchronisation.
            if (snap.metadata.fromCache) return;
            setStatus("noMember");
            return;
          }
          const data = snap.data() as Omit<Member, "uid">;
          const m: Member = { ...data, uid: u.uid };
          setMember(m);
          if (!m.active) setStatus("inactive");
          else if (!isRole(m.role)) {
            setError(`Rôle inconnu : ${String(m.role)}`);
            setStatus("error");
          } else setStatus("ready");
        },
        (e) => {
          setError(authErrorMessage(e));
          setStatus("error");
        },
      );
      syncDeviceCounters();
    });
    return () => {
      unsubMember?.();
      unsubAuth();
    };
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      member,
      role: status === "ready" && member ? member.role : null,
      error,
      login: async (username, password) => {
        await signInWithEmailAndPassword(auth, usernameToEmail(username), password);
      },
      logout: async () => {
        await signOut(auth);
      },
      changePassword: async (newPassword) => {
        if (!auth.currentUser) throw new Error("Non connecté.");
        await updatePassword(auth.currentUser, newPassword);
      },
    }),
    [status, user, member, error],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans <AuthProvider>.");
  return ctx;
}

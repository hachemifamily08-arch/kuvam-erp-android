import { initializeApp, getApps, type FirebaseOptions } from "firebase/app";
import { getAuth } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";

// Configuration chargée au démarrage par main.tsx (voir config.ts).
const loaded = typeof window !== "undefined" ? window.__KUVAM_FIREBASE_CONFIG__ : null;

export const firebaseConfig: FirebaseOptions = loaded ?? {};

/** Configuration introuvable : l'écran de connexion affiche un message au lieu de planter. */
export const firebaseConfigMissing = !loaded;

/** Entreprise utilisée pour les nouveaux documents (champ company_id de l'ancien système). */
export const COMPANY_ID = Number(import.meta.env.VITE_COMPANY_ID ?? 1) || 1;

export const app = getApps()[0] ?? initializeApp(firebaseConfigMissing ? { apiKey: "missing", projectId: "missing", appId: "missing" } : firebaseConfig);

export const auth = getAuth(app);
auth.languageCode = "fr";

// Cache local persistant : l'application continue de fonctionner sans réseau
// et envoie les modifications à la reconnexion. Plusieurs onglets peuvent être ouverts.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

// Configuration Firebase de l'application web.
//
// Ordre de recherche :
//  1. variables VITE_FIREBASE_* (fichier .env, pour le développement)
//  2. configuration fournie automatiquement par Firebase Hosting (/__/firebase/init.json)
//  3. dernière configuration connue, gardée sur l'appareil (démarrage hors ligne)

import type { FirebaseOptions } from "firebase/app";

const CACHE_KEY = "kuvam.firebaseConfig.v1";

declare global {
  interface Window {
    __KUVAM_FIREBASE_CONFIG__?: FirebaseOptions | null;
  }
}

function fromEnv(): FirebaseOptions | null {
  const env = import.meta.env;
  if (!env.VITE_FIREBASE_API_KEY || !env.VITE_FIREBASE_PROJECT_ID || !env.VITE_FIREBASE_APP_ID) return null;
  return {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  };
}

function isValid(c: unknown): c is FirebaseOptions {
  const o = c as FirebaseOptions | null;
  return !!o && typeof o.apiKey === "string" && typeof o.projectId === "string" && typeof o.appId === "string";
}

export async function loadFirebaseConfig(): Promise<FirebaseOptions | null> {
  const env = fromEnv();
  if (env) return env;
  try {
    const res = await fetch("/__/firebase/init.json", { cache: "no-store" });
    if (res.ok) {
      const cfg = await res.json();
      if (isValid(cfg)) {
        localStorage.setItem(CACHE_KEY, JSON.stringify(cfg));
        return cfg;
      }
    }
  } catch {
    // Hors ligne : on utilise la configuration gardée sur l'appareil.
  }
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    return isValid(cached) ? cached : null;
  } catch {
    return null;
  }
}

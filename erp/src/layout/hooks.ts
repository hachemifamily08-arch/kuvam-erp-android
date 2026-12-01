import { useEffect, useState } from "react";
import { onSnapshotsInSync } from "firebase/firestore";
import { db, firebaseConfigMissing } from "../firebase";

/** Connexion Internet du navigateur. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Heure de la dernière synchronisation complète avec Firestore. */
export function useLastSync(): Date | null {
  const [last, setLast] = useState<Date | null>(null);
  useEffect(() => {
    if (firebaseConfigMissing) return;
    return onSnapshotsInSync(db, () => setLast(new Date()));
  }, []);
  return last;
}

export type Theme = "light" | "dark";
const THEME_KEY = "kuvam.theme";

function initialTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}

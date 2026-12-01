import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { loadFirebaseConfig } from "./config";
import "./index.css";

// Applique le thème enregistré avant le premier affichage (évite un flash blanc).
try {
  const saved = localStorage.getItem("kuvam.theme");
  const dark = saved ? saved === "dark" : window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", !!dark);
} catch {
  /* stockage indisponible */
}

// Garde l'application sur l'appareil pour pouvoir l'ouvrir sans réseau.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

(async () => {
  window.__KUVAM_FIREBASE_CONFIG__ = await loadFirebaseConfig();
  // Firebase n'est chargé qu'une fois la configuration connue.
  const { default: App } = await import("./App");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
})();

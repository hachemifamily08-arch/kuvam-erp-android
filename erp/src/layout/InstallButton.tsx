// Bouton « Installer » : ajoute Kuvam ERP comme application sur Windows (Chrome ou Edge) et Android.

import { useEffect, useState } from "react";
import { MonitorDown } from "lucide-react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

export const isInstalledApp = () =>
  typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: window-controls-overlay)").matches);

export function useInstallPrompt() {
  const [available, setAvailable] = useState(!!deferred);
  useEffect(() => {
    const l = () => setAvailable(!!deferred);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  const install = async () => {
    if (!deferred) return false;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    setAvailable(false);
    return outcome === "accepted";
  };
  return { available, install, installed: isInstalledApp() };
}

export function InstallButton() {
  const { available, install, installed } = useInstallPrompt();
  if (!available || installed) return null;
  return (
    <button onClick={install} title="Installer Kuvam ERP sur cet appareil (icône sur le bureau, fenêtre à part)"
      className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800">
      <MonitorDown className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">Installer</span>
    </button>
  );
}

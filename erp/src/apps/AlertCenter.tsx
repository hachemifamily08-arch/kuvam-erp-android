// Centre d'alertes des applications téléphone : bandeaux en haut de l'écran, son, vibration
// et notification du téléphone (si autorisée). Les événements manqués pendant que l'appli était fermée
// s'affichent à la réouverture.

import { useEffect, useRef, useState } from "react";
import { Bell, X } from "lucide-react";
import { freshEvents, type AlertEvent } from "../domain/alerts";

const canNotify = typeof window !== "undefined" && "Notification" in window;

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination); o.frequency.value = 880; g.gain.value = 0.15;
    o.start(); o.stop(ctx.currentTime + 0.25);
    setTimeout(() => void ctx.close(), 600);
  } catch { /* son bloqué : tant pis */ }
}

async function systemNotify(e: AlertEvent, icon: string) {
  if (!canNotify || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg) await reg.showNotification(e.title, { body: e.body, icon, badge: icon, tag: e.id, data: { url: location.pathname } });
    else new Notification(e.title, { body: e.body, icon });
  } catch { /* ignoré */ }
}

export function AlertCenter({ uid, events, ready, icon }: { uid: string; events: AlertEvent[]; ready: boolean; icon: string }) {
  const [toasts, setToasts] = useState<AlertEvent[]>([]);
  const [perm, setPerm] = useState<NotificationPermission | "none">(canNotify ? Notification.permission : "none");
  const key = `kuvam-alerts-seen-${uid}`;
  const first = useRef(true);

  useEffect(() => {
    if (!ready || !uid) return;
    let seen = 0;
    try { seen = Number(localStorage.getItem(key)) || 0; } catch { /* stockage indisponible */ }
    if (!seen) { // première ouverture : on ne rejoue pas l'historique
      try { localStorage.setItem(key, String(Date.now())); } catch { /* ignoré */ }
      first.current = false;
      return;
    }
    const fresh = freshEvents(events, seen);
    first.current = false;
    if (!fresh.length) return;
    try { localStorage.setItem(key, String(fresh[0].ts)); } catch { /* ignoré */ }
    setToasts((prev) => [...fresh, ...prev].slice(0, 12));
    beep();
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* ignoré */ }
    fresh.slice(0, 3).forEach((e) => void systemNotify(e, icon));
  }, [events, ready, uid, key, icon]);

  const ask = async () => { try { setPerm(await Notification.requestPermission()); } catch { /* ignoré */ } };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]" aria-live="polite">
      {perm === "default" && (
        <button onClick={ask} className="pointer-events-auto flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-stone-900 shadow-lg">
          <Bell className="h-5 w-5" aria-hidden />Activer les notifications sur ce téléphone
        </button>
      )}
      {toasts.length > 1 && (
        <button onClick={() => setToasts([])} className="pointer-events-auto self-end rounded-full bg-stone-900/90 px-3 py-1 text-xs text-white">Tout effacer ({toasts.length})</button>
      )}
      {toasts.slice(0, 4).map((t) => (
        <div key={t.id} className="pointer-events-auto flex items-start gap-3 rounded-xl border-l-4 border-amber-500 bg-white p-3 shadow-lg dark:bg-stone-900">
          <Bell className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold leading-tight">{t.title}</div>
            <div className="text-sm text-stone-600 dark:text-stone-300">{t.body}</div>
            <div className="text-xs text-stone-400">{new Date(t.ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</div>
          </div>
          <button onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))} aria-label="Fermer" className="rounded-lg p-1 text-stone-500"><X className="h-5 w-5" /></button>
        </div>
      ))}
    </div>
  );
}

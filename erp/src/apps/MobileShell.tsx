// Cadre commun des applications téléphone : en-tête, contenu, barre d'onglets en bas.

import type { ReactNode } from "react";
import { Download, LogOut, WifiOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { useInstallPrompt } from "../layout/InstallButton";
import { useOnline } from "../layout/hooks";
import { cn } from "../components/ui";

export interface MobileTab<K extends string> { key: K; label: string; icon: LucideIcon; badge?: number }

export function MobileShell<K extends string>({ title, icon, accent, tabs, tab, onTab, children, headerExtra }: {
  title: string;
  icon: string;
  accent: string; // classe Tailwind de couleur de fond de l'en-tête
  tabs?: MobileTab<K>[];
  tab?: K;
  onTab?: (k: K) => void;
  children: ReactNode;
  headerExtra?: ReactNode;
}) {
  const { member, logout } = useAuth();
  const online = useOnline();
  const install = useInstallPrompt();
  return (
    <div className="flex min-h-dvh flex-col bg-stone-100 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className={cn("sticky top-0 z-30 flex items-center gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white shadow", accent)}>
        <img src={icon} alt="" className="h-9 w-9 rounded-lg" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold leading-tight">{title}</div>
          <div className="truncate text-xs opacity-80">{member?.name ?? ""}</div>
        </div>
        {!online && <span className="flex items-center gap-1 rounded-full bg-white/20 px-2 py-1 text-xs"><WifiOff className="h-3.5 w-3.5" aria-hidden />Hors ligne</span>}
        {headerExtra}
        <button onClick={() => window.confirm("Se déconnecter de cet appareil ?") && void logout()} className="rounded-lg p-2 hover:bg-white/15" aria-label="Se déconnecter"><LogOut className="h-5 w-5" /></button>
      </header>

      {install.available && !install.installed && (
        <button onClick={install.install} className="mx-4 mt-3 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-400 bg-white px-4 py-3 text-sm font-semibold dark:bg-stone-900">
          <Download className="h-5 w-5" aria-hidden />Installer l'application sur ce téléphone
        </button>
      )}

      <main className={cn("flex-1 px-4 py-4", tabs && "pb-24")}>{children}</main>

      {tabs && onTab && (
        <nav className="fixed inset-x-0 bottom-0 z-30 grid border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-stone-800 dark:bg-stone-900" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map((t) => (
            <button key={t.key} onClick={() => onTab(t.key)} aria-current={tab === t.key ? "page" : undefined}
              className={cn("relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium", tab === t.key ? "text-amber-600 dark:text-amber-400" : "text-stone-500")}>
              <t.icon className="h-6 w-6" aria-hidden />
              {t.label}
              {!!t.badge && <span className="absolute right-[22%] top-1 min-w-4 rounded-full bg-red-600 px-1 text-[10px] leading-4 text-white">{t.badge > 99 ? "99+" : t.badge}</span>}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/** Carte chiffre clé, gros caractères. */
export function BigStat({ label, value, sub, tone, onClick }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "danger" | "success" | "warning"; onClick?: () => void }) {
  const color = tone === "danger" ? "text-red-600" : tone === "success" ? "text-emerald-700 dark:text-emerald-400" : tone === "warning" ? "text-amber-700 dark:text-amber-400" : "";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className="rounded-2xl bg-white p-4 text-left shadow-sm dark:bg-stone-900">
      <div className="text-xs font-medium text-stone-500">{label}</div>
      <div className={cn("mt-1 text-xl font-bold tabular-nums leading-tight", color)}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-stone-500">{sub}</div>}
    </Tag>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-5">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ListCard({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl bg-white shadow-sm dark:divide-stone-800 dark:bg-stone-900">{children}</ul>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-white p-5 text-center text-sm text-stone-500 shadow-sm dark:bg-stone-900">{children}</p>;
}

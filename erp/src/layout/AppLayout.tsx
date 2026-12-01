import { useEffect, useState } from "react";
import { InstallButton } from "./InstallButton";
import { NavLink, Outlet, useLocation } from "react-router";
import { Cloud, CloudOff, LogOut, Menu, Moon, Search, Sun, X } from "lucide-react";
import { canAccess, ROLE_LABELS } from "../auth/roles";
import { useAuth } from "../auth/AuthProvider";
import { getLocalDevice } from "../data/device";
import { cn } from "../components/ui";
import { NAV_GROUPS, NAV_ITEMS } from "./navigation";
import { CommandPalette } from "./CommandPalette";
import { useLastSync, useOnline, useTheme } from "./hooks";

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { role } = useAuth();
  return (
    <nav aria-label="Menu principal" className="flex h-full flex-col gap-5 overflow-y-auto px-3 py-4">
      <div className="flex items-center gap-2 px-2">
        <img src="/icon.svg" alt="" className="h-8 w-8" />
        <div className="leading-tight">
          <div className="font-semibold text-stone-900 dark:text-stone-50">Kuvam ERP</div>
          <div className="text-xs text-stone-500">Kuvam Décorations</div>
        </div>
      </div>
      {NAV_GROUPS.map((group) => {
        const items = NAV_ITEMS.filter((i) => i.group === group && canAccess(role, i.key));
        if (!items.length) return null;
        return (
          <div key={group}>
            <div className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-stone-400">{group}</div>
            <ul className="space-y-0.5">
              {items.map((i) => (
                <li key={i.key}>
                  <NavLink
                    to={i.path}
                    end={i.path === "/"}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors",
                        isActive
                          ? "bg-stone-900 text-white dark:bg-amber-500 dark:text-stone-950"
                          : "text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800",
                      )
                    }
                  >
                    <i.icon className="h-4 w-4 shrink-0" aria-hidden />
                    {i.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

export function AppLayout() {
  const { member, logout } = useAuth();
  const online = useOnline();
  const lastSync = useLastSync();
  const [theme, toggleTheme] = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const device = getLocalDevice();

  useEffect(() => setMobileOpen(false), [location.pathname]);

  return (
    <div className="flex min-h-dvh bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-stone-200 bg-white lg:block dark:border-stone-800 dark:bg-stone-900">
        <Sidebar />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-stone-950/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl dark:bg-stone-900">
            <button className="absolute right-3 top-4 rounded p-1 text-stone-500" onClick={() => setMobileOpen(false)} aria-label="Fermer le menu">
              <X className="h-5 w-5" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-stone-200 bg-white/90 px-3 backdrop-blur sm:px-5 dark:border-stone-800 dark:bg-stone-900/90">
          <button className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 lg:hidden dark:text-stone-300 dark:hover:bg-stone-800" onClick={() => setMobileOpen(true)} aria-label="Ouvrir le menu">
            <Menu className="h-5 w-5" />
          </button>

          <button
            onClick={() => setPaletteOpen(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-left text-sm text-stone-500 hover:border-stone-300 sm:max-w-md dark:border-stone-700 dark:bg-stone-800"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">Rechercher…</span>
            <kbd className="ml-auto hidden rounded border border-stone-300 px-1.5 text-xs sm:inline dark:border-stone-600">Ctrl K</kbd>
          </button>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <InstallButton />
            <span
              title={online ? `En ligne${lastSync ? ` — synchronisé à ${lastSync.toLocaleTimeString("fr-FR")}` : ""}` : "Hors ligne — les modifications seront envoyées à la reconnexion"}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium",
                online ? "text-emerald-700 dark:text-emerald-400" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
              )}
            >
              {online ? <Cloud className="h-4 w-4" aria-hidden /> : <CloudOff className="h-4 w-4" aria-hidden />}
              <span className="hidden sm:inline">{online ? "En ligne" : "Hors ligne"}</span>
            </span>

            <button onClick={toggleTheme} className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Changer de thème">
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <NavLink to="/compte" className="hidden text-right leading-tight sm:block" title="Mon compte">
              <div className="text-sm font-medium">{member?.name}</div>
              <div className="text-xs text-stone-500">
                {member ? ROLE_LABELS[member.role] : ""}
                {device ? ` · Poste ${device.letter}` : ""}
              </div>
            </NavLink>

            <button onClick={() => void logout()} className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Se déconnecter" title="Se déconnecter">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} toggleTheme={toggleTheme} />
    </div>
  );
}

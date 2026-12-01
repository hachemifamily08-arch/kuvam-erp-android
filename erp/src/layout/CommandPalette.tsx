import { useEffect, useState } from "react";
import { Command } from "cmdk";
import { useNavigate } from "react-router";
import { KeyRound, LogOut, Moon } from "lucide-react";
import { canAccess } from "../auth/roles";
import { useAuth } from "../auth/AuthProvider";
import { NAV_ITEMS } from "./navigation";

/** Recherche globale (Ctrl+K ou ⌘K). Pour l'instant : navigation et actions rapides. */
export function CommandPalette({ open, setOpen, toggleTheme }: { open: boolean; setOpen: (v: boolean) => void; toggleTheme: () => void }) {
  const navigate = useNavigate();
  const { role, logout } = useAuth();
  const [search, setSearch] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Recherche globale"
      className="fixed left-1/2 top-[15vh] z-50 w-[92vw] max-w-lg -translate-x-1/2 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
      overlayClassName="fixed inset-0 z-40 bg-stone-950/40"
    >
      <Command.Input
        value={search}
        onValueChange={setSearch}
        placeholder="Aller à un module, une action…"
        className="w-full border-b border-stone-200 bg-transparent px-4 py-3 text-sm outline-none dark:border-stone-700 dark:text-stone-100"
      />
      <Command.List className="max-h-80 overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-sm text-stone-500">Aucun résultat.</Command.Empty>
        <Command.Group heading="Modules" className="text-xs text-stone-500 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1">
          {NAV_ITEMS.filter((i) => canAccess(role, i.key)).map((i) => (
            <Command.Item
              key={i.key}
              value={`${i.label} ${i.description}`}
              onSelect={() => run(() => navigate(i.path))}
              className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-stone-800 data-[selected=true]:bg-amber-100 dark:text-stone-200 dark:data-[selected=true]:bg-stone-800"
            >
              <i.icon className="h-4 w-4 text-stone-500" aria-hidden />
              {i.label}
            </Command.Item>
          ))}
        </Command.Group>
        <Command.Group heading="Actions" className="text-xs text-stone-500 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1">
          {[
            { label: "Changer de thème (clair / sombre)", icon: Moon, fn: toggleTheme },
            { label: "Changer mon mot de passe", icon: KeyRound, fn: () => navigate("/compte") },
            { label: "Se déconnecter", icon: LogOut, fn: () => void logout() },
          ].map((a) => (
            <Command.Item
              key={a.label}
              value={a.label}
              onSelect={() => run(a.fn)}
              className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-stone-800 data-[selected=true]:bg-amber-100 dark:text-stone-200 dark:data-[selected=true]:bg-stone-800"
            >
              <a.icon className="h-4 w-4 text-stone-500" aria-hidden />
              {a.label}
            </Command.Item>
          ))}
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}

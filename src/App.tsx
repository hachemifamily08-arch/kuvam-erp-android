// Application : connexion, menu et pages. Navigation simple par adresse (/clients, /commandes…).

import { useCallback, useEffect, useState } from "react";
import { api, ROLE_LABEL, type Me } from "./api";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { Clients } from "./pages/Clients";
import { Orders } from "./pages/Orders";
import { ShopOrders } from "./pages/ShopOrders";
import { Users } from "./pages/Users";
import { Planning } from "./pages/Planning";
import { Workshop } from "./pages/Workshop";
import { Materials } from "./pages/Materials";
import { Products } from "./pages/Products";
import { Setup } from "./pages/Setup";
import { cx, Loading } from "./ui";

const PAGES = [
  { path: "/", label: "Accueil", show: () => true },
  { path: "/commandes", label: "Commandes", show: () => true },
  { path: "/planning", label: "Planning", show: () => true },
  { path: "/atelier", label: "Atelier (postes)", show: () => true },
  { path: "/boutique", label: "Boutique en ligne", show: () => true },
  { path: "/clients", label: "Clients", show: (m: Me) => m.role !== "ATELIER" },
  { path: "/matieres", label: "Matières", show: () => true },
  { path: "/produits", label: "Produits", show: () => true },
  { path: "/reglages", label: "Postes et horaires", show: (m: Me) => m.role === "ADMIN" },
  { path: "/comptes", label: "Comptes", show: (m: Me) => m.role === "ADMIN" },
];

export function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  const go = useCallback((p: string) => { history.pushState(null, "", p); setPath(p); scrollTo(0, 0); }, []);
  return [path, go] as const;
}

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [path, go] = usePath();
  const [menu, setMenu] = useState(false);

  const load = useCallback(() => api<Me>("/me").then(setMe).catch(() => setMe(null)), []);
  useEffect(() => { void load(); const f = () => setMe(null); addEventListener("kuvam:logout", f); return () => removeEventListener("kuvam:logout", f); }, [load]);

  if (me === undefined) return <Loading />;
  if (!me) return <Login onDone={load} />;

  const pages = PAGES.filter((p) => p.show(me));
  const current = pages.find((p) => p.path === path) ?? pages[0];
  const logout = async () => { await api("/logout", { method: "POST" }).catch(() => {}); setMe(null); go("/"); };

  return (
    <div className="min-h-dvh md:flex">
      <header className="sticky top-0 z-40 flex items-center gap-3 bg-stone-900 px-4 py-3 text-white md:hidden">
        <button onClick={() => setMenu(!menu)} className="rounded-lg px-2 py-1 text-xl" aria-label="Menu">☰</button>
        <img src="/icon.svg" alt="" className="h-7 w-7" />
        <span className="flex-1 font-semibold">{current.label}</span>
      </header>
      <aside className={cx("fixed inset-y-0 left-0 z-50 w-64 flex-col bg-stone-900 p-4 text-stone-200 md:sticky md:top-0 md:flex md:h-dvh", menu ? "flex" : "hidden")}>
        <div className="mb-6 flex items-center gap-3">
          <img src="/icon.svg" alt="" className="h-9 w-9" />
          <div><div className="font-bold text-white">Kuvam ERP</div><div className="text-xs text-stone-400">{me.name} · {ROLE_LABEL[me.role]}</div></div>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {pages.map((p) => (
            <button key={p.path} onClick={() => { go(p.path); setMenu(false); }}
              className={cx("rounded-lg px-3 py-2 text-left text-sm font-medium", p === current ? "bg-amber-500 text-stone-900" : "hover:bg-stone-800")}>{p.label}</button>
          ))}
        </nav>
                <button onClick={logout} className="rounded-lg px-3 py-2 text-left text-sm text-stone-400 hover:bg-stone-800">Se déconnecter</button>
      </aside>
      {menu && <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setMenu(false)} />}
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">
        {current.path === "/" && <Dashboard me={me} go={go} />}
        {current.path === "/commandes" && <Orders me={me} />}
        {current.path === "/boutique" && <ShopOrders me={me} />}
        {current.path === "/clients" && <Clients me={me} />}
        {current.path === "/comptes" && <Users me={me} />}
        {current.path === "/planning" && <Planning />}
        {current.path === "/atelier" && <Workshop me={me} />}
        {current.path === "/matieres" && <Materials me={me} />}
        {current.path === "/produits" && <Products me={me} />}
        {current.path === "/reglages" && <Setup />}
      </main>
    </div>
  );
}

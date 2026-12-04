import { useState } from "react";
import { api, ROLE_LABEL, type Me, type Role } from "../api";
import { useData } from "../useData";
import { Alert, Button, Card, Field, Input, Loading, PageTitle, Select } from "../ui";

interface U { id: number; email: string; name: string; role: Role; active: number }

export function Users({ me }: { me: Me }) {
  const { data, error, reload } = useData<U[]>("/users", 0);
  const [f, setF] = useState({ name: "", email: "", role: "ATELIER" as Role, password: "" });
  const [msg, setMsg] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setMsg(null); try { await fn(); await reload(); setMsg({ tone: "info", text: ok }); } catch (e) { setMsg({ tone: "danger", text: (e as Error).message }); } };
  return (
    <>
      <PageTitle title="Comptes" sub="Patron : tout. Commercial : clients et commandes. Comptabilité : lecture et chiffres. Atelier : planning et tâches, sans montants." />
      {error && <Alert>{error}</Alert>}
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {!data ? <Loading /> : (
        <div className="mb-6 space-y-2">{data.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-3 ring-1 ring-stone-200">
            <div className="flex-1"><div className="font-medium">{u.name}{!u.active && <span className="ml-2 text-xs text-red-600">désactivé</span>}</div><div className="text-xs text-stone-500">{u.email}</div></div>
            <Select className="w-40" value={u.role} disabled={u.id === me.id} onChange={(e) => run(() => api(`/users/${u.id}`, { method: "PATCH", body: { role: e.target.value } }), "Rôle modifié.")}>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </Select>
            <Button variant="ghost" onClick={() => { const p = prompt(`Nouveau mot de passe pour ${u.name} (8 caractères minimum)`); if (p) void run(() => api(`/users/${u.id}`, { method: "PATCH", body: { password: p } }), "Mot de passe changé."); }}>Mot de passe</Button>
            {u.id !== me.id && <Button variant="ghost" onClick={() => run(() => api(`/users/${u.id}`, { method: "PATCH", body: { active: !u.active } }), u.active ? "Compte désactivé." : "Compte réactivé.")}>{u.active ? "Désactiver" : "Réactiver"}</Button>}
          </div>))}
        </div>
      )}
      <Card className="space-y-3">
        <h2 className="font-semibold">Nouveau compte</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nom"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Rôle"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
          <Field label="Mot de passe provisoire"><Input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></Field>
        </div>
        <Button onClick={() => run(async () => { await api("/users", { body: f }); setF({ name: "", email: "", role: "ATELIER", password: "" }); }, "Compte créé.")}>Créer le compte</Button>
      </Card>
    </>
  );
}

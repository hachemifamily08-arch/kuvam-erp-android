// Connexion. Au tout premier lancement (aucun compte), création du compte patron.

import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { Alert, Button, Field, Input } from "../ui";

export function Login({ onDone }: { onDone: () => void }) {
  const [setup, setSetup] = useState<boolean | null>(null);
  const [f, setF] = useState({ name: "", email: "", password: "", password2: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ needed: boolean }>("/setup").then((r) => setSetup(r.needed)).catch(() => setSetup(false)); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (setup && f.password !== f.password2) return setError("Les deux mots de passe ne sont pas identiques.");
    setBusy(true);
    try { await api(setup ? "/setup" : "/login", { body: f }); onDone(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="flex min-h-dvh items-center justify-center bg-stone-900 p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="" className="h-11 w-11" />
          <div><h1 className="text-lg font-bold">Kuvam ERP</h1><p className="text-sm text-stone-500">{setup ? "Création du compte patron" : "Connexion"}</p></div>
        </div>
        {setup && <Alert tone="info">Premier lancement : ce compte sera le compte patron. Vous créerez ensuite les autres comptes.</Alert>}
        {error && <Alert>{error}</Alert>}
        {setup && <Field label="Votre nom"><Input value={f.name} onChange={set("name")} required autoComplete="name" /></Field>}
        <Field label="E-mail"><Input type="email" value={f.email} onChange={set("email")} required autoComplete="username" /></Field>
        <Field label="Mot de passe" hint={setup ? "8 caractères minimum." : undefined}><Input type="password" value={f.password} onChange={set("password")} required autoComplete={setup ? "new-password" : "current-password"} /></Field>
        {setup && <Field label="Répéter le mot de passe"><Input type="password" value={f.password2} onChange={set("password2")} required autoComplete="new-password" /></Field>}
        <Button type="submit" className="w-full py-3" disabled={busy || setup === null}>{busy ? "Un instant…" : setup ? "Créer le compte patron" : "Se connecter"}</Button>
      </form>
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { useAuth, authErrorMessage } from "../auth/AuthProvider";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "../auth/roles";
import { passwordError } from "../auth/username";
import { getLocalDevice } from "../data/device";
import { Alert, Button, Card, Field, Input, PageHeader } from "../components/ui";

export function AccountPage() {
  const { member, changePassword } = useAuth();
  const device = getLocalDevice();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ tone: "danger" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const err = passwordError(pw) ?? (pw !== pw2 ? "Les deux mots de passe ne correspondent pas." : null);
    if (err) return setMsg({ tone: "danger", text: err });
    setBusy(true);
    try {
      await changePassword(pw);
      setPw(""); setPw2("");
      setMsg({ tone: "info", text: "Mot de passe modifié." });
    } catch (e2) {
      setMsg({ tone: "danger", text: authErrorMessage(e2) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Mon compte" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <dl className="space-y-3 text-sm">
            <div><dt className="text-stone-500">Nom</dt><dd className="font-medium">{member?.name}</dd></div>
            <div><dt className="text-stone-500">Identifiant</dt><dd className="font-medium">{member?.username}</dd></div>
            <div><dt className="text-stone-500">Rôle</dt><dd className="font-medium">{member ? `${ROLE_LABELS[member.role]} — ${ROLE_DESCRIPTIONS[member.role]}` : ""}</dd></div>
            <div><dt className="text-stone-500">Cet appareil</dt><dd className="font-medium">{device ? `${device.name} (lettre ${device.letter})` : "Non enregistré"}</dd></div>
          </dl>
        </Card>
        <Card>
          <h2 className="mb-4 font-semibold">Changer mon mot de passe</h2>
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="Nouveau mot de passe" htmlFor="pw1"><Input id="pw1" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            <Field label="Confirmer" htmlFor="pw2"><Input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
            {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
            <Button type="submit" disabled={busy || !pw}>{busy ? "Enregistrement…" : "Enregistrer"}</Button>
          </form>
        </Card>
      </div>
    </>
  );
}

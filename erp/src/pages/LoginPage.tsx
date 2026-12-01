import { useState, type FormEvent } from "react";
import { authErrorMessage, useAuth } from "../auth/AuthProvider";
import { firebaseConfigMissing } from "../firebase";
import { Alert, Button, Card, Field, Input } from "../components/ui";
import { APP_INFO, currentApp } from "../apps/appInfo";

export function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-stone-100 p-4 dark:bg-stone-950">
      <Card className="w-full max-w-sm p-7">
        <div className="mb-6 flex items-center gap-3">
          <img src={APP_INFO[currentApp()].icon} alt="" className="h-10 w-10" />
          <div>
            <h1 className="text-lg font-semibold text-stone-900 dark:text-stone-50">{APP_INFO[currentApp()].title}</h1>
            <p className="text-sm text-stone-500">{APP_INFO[currentApp()].subtitle}</p>
          </div>
        </div>

        {firebaseConfigMissing ? (
          <Alert tone="danger">
            Configuration Firebase manquante. Copiez le fichier <code>.env.example</code> en <code>.env</code> et remplissez-le avec la configuration de l'application web (voir LISEZ-MOI).
          </Alert>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="Identifiant" htmlFor="username">
              <Input id="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
            </Field>
            <Field label="Mot de passe" htmlFor="password">
              <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            {error && <Alert tone="danger">{error}</Alert>}
            <Button type="submit" className="w-full" disabled={busy || !username || !password}>
              {busy ? "Connexion…" : "Se connecter"}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}

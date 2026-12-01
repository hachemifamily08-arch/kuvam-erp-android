import { useState, type FormEvent } from "react";
import { MonitorSmartphone } from "lucide-react";
import { useAuth, authErrorMessage } from "../auth/AuthProvider";
import { guessDeviceType, registerDevice, type LocalDevice } from "../data/device";
import { Alert, Button, Card, Field, Input, Spinner } from "../components/ui";
import { useOnline } from "../layout/hooks";

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center bg-stone-100 p-4 dark:bg-stone-950"><Card className="w-full max-w-md p-7">{children}</Card></div>;
}

export function LoadingPage() {
  return <div className="flex min-h-dvh items-center justify-center bg-stone-100 dark:bg-stone-950"><Spinner /></div>;
}

/** Connecté à Firebase, mais pas (ou plus) autorisé dans l'ERP. */
export function NoAccessPage() {
  const { status, user, error, logout } = useAuth();
  const msg =
    status === "inactive" ? "Votre compte est désactivé. Contactez l'administrateur." :
    status === "noMember" ? "Votre compte n'a pas encore d'accès à l'ERP. Demandez à l'administrateur de vous créer un accès." :
    error ?? "Accès impossible.";
  return (
    <Shell>
      <h1 className="mb-2 text-lg font-semibold">Accès refusé</h1>
      <Alert tone="danger">{msg}</Alert>
      <p className="mt-3 text-xs text-stone-500">Compte : {user?.email}</p>
      <Button variant="secondary" className="mt-5 w-full" onClick={() => void logout()}>Se déconnecter</Button>
    </Shell>
  );
}

/** Premier lancement sur un appareil : on lui attribue un numéro et une lettre de poste. */
export function DeviceSetupPage({ onDone }: { onDone: (d: LocalDevice) => void }) {
  const { user, logout } = useAuth();
  const online = useOnline();
  const [name, setName] = useState(guessDeviceType() === "telephone" ? "Téléphone " : "PC ");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await registerDevice(name, user.uid));
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <div className="mb-4 flex items-center gap-3">
        <MonitorSmartphone className="h-8 w-8 text-amber-600" aria-hidden />
        <h1 className="text-lg font-semibold">Enregistrer cet appareil</h1>
      </div>
      <p className="mb-5 text-sm text-stone-600 dark:text-stone-400">
        Chaque PC ou téléphone reçoit une lettre (A, B, C…) utilisée dans les numéros de documents, par exemple FA26-<b>D</b>0001.
        Cela permet de travailler hors ligne sans jamais créer deux fois le même numéro. Cette étape ne se fait qu'une fois par appareil.
      </p>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom de l'appareil" htmlFor="device-name" hint="Par exemple : PC bureau Boufarik, Téléphone Kenza">
          <Input id="device-name" value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        {!online && <Alert>Une connexion Internet est nécessaire pour cette étape.</Alert>}
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" className="w-full" disabled={busy || !online || name.trim().length < 2}>
          {busy ? "Enregistrement…" : "Enregistrer l'appareil"}
        </Button>
      </form>
      <button className="mt-4 w-full text-center text-sm text-stone-500 hover:underline" onClick={() => void logout()}>Se déconnecter</button>
    </Shell>
  );
}

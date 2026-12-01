import { useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { UserPlus } from "lucide-react";
import { db } from "../../firebase";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, type Role } from "../../auth/roles";
import { normalizeUsername, passwordError, usernameError } from "../../auth/username";
import { createMember, subscribeMembers, updateMember, type Member } from "../../data/members";
import { getLocalDevice } from "../../data/device";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { formatDateFr } from "../../domain/dates";
import { CompanyCard } from "./CompanyCard";
import { BasculeCard } from "./BasculeCard";

interface Worker { id: string; name: string; code?: string; active?: number | boolean }
interface Device { id: string; name?: string; letter?: string; date?: string; type?: string; app?: string }

function useCollection<T>(name: string, map: (id: string, data: Record<string, unknown>) => T) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(
    () => onSnapshot(collection(db, name), (s) => setItems(s.docs.map((d) => map(d.id, d.data()))), (e) => setError(authErrorMessage(e))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name],
  );
  return { items, error };
}

function CreateUserForm({ workers, existing, onCreated }: { workers: Worker[]; existing: Member[]; onCreated: () => void }) {
  const { user } = useAuth();
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("ATELIER");
  const [workerId, setWorkerId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const err =
      usernameError(username) ??
      (existing.some((m) => m.username === normalizeUsername(username)) ? "Cet identifiant existe déjà." : null) ??
      passwordError(password);
    if (err) return setError(err);
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await createMember({ username, name, password, role, worker_id: workerId ? Number(workerId) : null }, user.uid);
      setUsername(""); setName(""); setPassword(""); setWorkerId(""); setRole("ATELIER");
      onCreated();
    } catch (e2) {
      setError(authErrorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-2" noValidate>
      <Field label="Identifiant de connexion" htmlFor="nu-username" hint={username ? `Se connectera avec : ${normalizeUsername(username)}` : "Ex. : kenza, riad.sakri"}>
        <Input id="nu-username" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" required />
      </Field>
      <Field label="Nom affiché" htmlFor="nu-name">
        <Input id="nu-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. : Kenza" />
      </Field>
      <Field label="Mot de passe provisoire" htmlFor="nu-pw" hint="8 caractères minimum. La personne pourra le changer ensuite.">
        <Input id="nu-pw" type="text" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
      </Field>
      <Field label="Rôle" htmlFor="nu-role" hint={ROLE_DESCRIPTIONS[role]}>
        <Select id="nu-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </Select>
      </Field>
      <Field label="Fiche employé liée (facultatif)" htmlFor="nu-worker" hint="Pour l'atelier : relie le compte à la fiche de pointage.">
        <Select id="nu-worker" value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
          <option value="">— Aucune —</option>
          {workers.map((w) => <option key={w.id} value={w.id}>{w.name}{w.code ? ` (${w.code})` : ""}</option>)}
        </Select>
      </Field>
      <div className="flex items-end">
        <Button type="submit" disabled={busy} className="w-full md:w-auto">
          <UserPlus className="h-4 w-4" aria-hidden />
          {busy ? "Création…" : "Créer le compte"}
        </Button>
      </div>
      {error && <div className="md:col-span-2"><Alert tone="danger">{error}</Alert></div>}
    </form>
  );
}

function MemberRow({ m, workers, isSelf }: { m: Member; workers: Worker[]; isSelf: boolean }) {
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const save = async (changes: Partial<Member>) => {
    if (!user) return;
    setError(null);
    try {
      await updateMember(m.uid, changes, user.uid);
    } catch (e) {
      setError(authErrorMessage(e));
    }
  };
  const worker = workers.find((w) => Number(w.id) === m.worker_id);
  return (
    <tr className="border-t border-stone-100 align-top dark:border-stone-800">
      <td className="py-3 pr-3">
        <div className="font-medium">{m.name}</div>
        <div className="text-xs text-stone-500">{m.username}{worker ? ` · ${worker.name}` : ""}</div>
        {error && <div className="mt-1 text-xs text-red-600">{error}</div>}
      </td>
      <td className="py-3 pr-3">
        <Select aria-label={`Rôle de ${m.name}`} value={m.role} disabled={isSelf} onChange={(e) => void save({ role: e.target.value as Role })} className="min-w-44">
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </Select>
        {isSelf && <div className="mt-1 text-xs text-stone-500">Vous ne pouvez pas modifier votre propre rôle.</div>}
      </td>
      <td className="py-3 pr-3">{m.active ? <Badge tone="success">Actif</Badge> : <Badge tone="danger">Désactivé</Badge>}</td>
      <td className="py-3 text-right">
        {!isSelf && (
          <Button variant="secondary" onClick={() => void save({ active: !m.active })}>
            {m.active ? "Désactiver" : "Réactiver"}
          </Button>
        )}
      </td>
    </tr>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const workersQ = useCollection<Worker>("workers", (id, d) => ({ id, name: String(d.name ?? id), code: d.code as string | undefined, active: d.active as number | undefined }));
  const devicesQ = useCollection<Device>("devices", (id, d) => ({ id, ...(d as Omit<Device, "id">) }));
  const thisDevice = getLocalDevice();

  useEffect(() => subscribeMembers(setMembers, (e) => setMembersError(authErrorMessage(e))), []);

  const workers = useMemo(() => (workersQ.items ?? []).filter((w) => w.active === undefined || Boolean(w.active)).sort((a, b) => a.name.localeCompare(b.name)), [workersQ.items]);
  const devices = useMemo(() => (devicesQ.items ?? []).sort((a, b) => Number(a.id) - Number(b.id)), [devicesQ.items]);

  return (
    <>
      <PageHeader title="Paramètres" description="Entreprise, utilisateurs, rôles et appareils" />

      <CompanyCard />

      <Card className="mb-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Utilisateurs de l'ERP</h2>
            <p className="text-sm text-stone-500">Chaque personne a son propre identifiant et un rôle qui définit ce qu'elle voit.</p>
          </div>
          <Button variant={showForm ? "secondary" : "primary"} onClick={() => setShowForm((v) => !v)}>
            {showForm ? "Fermer" : "Nouvel utilisateur"}
          </Button>
        </div>
        {showForm && members && (
          <div className="mb-5 rounded-lg border border-stone-200 p-4 dark:border-stone-800">
            <CreateUserForm workers={workers} existing={members} onCreated={() => setShowForm(false)} />
          </div>
        )}
        {membersError && <Alert tone="danger">{membersError}</Alert>}
        {!members && !membersError && <Spinner />}
        {members && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-stone-500">
                  <th className="pb-2 pr-3 font-medium">Personne</th>
                  <th className="pb-2 pr-3 font-medium">Rôle</th>
                  <th className="pb-2 pr-3 font-medium">Statut</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {members.map((m) => <MemberRow key={m.uid} m={m} workers={workers} isSelf={m.uid === user?.uid} />)}
                {members.length === 0 && (
                  <tr><td colSpan={4} className="py-6 text-center text-stone-500">Aucun compte affiché (liste en cours de synchronisation ou appareil hors ligne).</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {members && <BasculeCard members={members} />}

      <Card>
        <h2 className="font-semibold">Appareils</h2>
        <p className="mb-4 text-sm text-stone-500">Chaque appareil a une lettre utilisée dans les numéros de documents (FA26-B0001).</p>
        {devicesQ.error && <Alert tone="danger">{devicesQ.error}</Alert>}
        {!devicesQ.items && !devicesQ.error && <Spinner />}
        {devicesQ.items && devices.length === 0 && <p className="text-sm text-stone-500">Aucun appareil affiché (synchronisation en cours ou hors ligne).</p>}
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-stone-100 font-semibold dark:bg-stone-800">{d.letter ?? "?"}</span>
              <div className="flex-1">
                <div className="font-medium">{d.name ?? `Poste ${d.id}`}</div>
                <div className="text-xs text-stone-500">
                  {d.app === "erp-web" ? "Nouvel ERP" : "Ancienne application"}{d.date ? ` · enregistré le ${formatDateFr(d.date)}` : ""}
                </div>
              </div>
              {thisDevice?.no === Number(d.id) && <Badge tone="success">Cet appareil</Badge>}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

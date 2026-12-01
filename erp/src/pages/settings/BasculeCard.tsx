// Remplacement de l'ancien ERP Windows : liste de contrôle et opérations de bascule.

import { useState, type ReactNode } from "react";
import { CheckCircle2, Circle, MonitorDown } from "lucide-react";
import { useAuth, authErrorMessage } from "../../auth/AuthProvider";
import { useCollection } from "../../data/store";
import { declareLegacyStopped, moveCosts, movePay, useBascule } from "../../data/sensitive";
import type { Member } from "../../data/members";
import type { Material, Product, Worker } from "../../data/types";
import { Alert, Button, Card } from "../../components/ui";
import { formatDateFr } from "../../domain/dates";
import { useInstallPrompt } from "../../layout/InstallButton";

/** Comptes de l'ancien ERP (collection users), à recréer dans le nouvel ERP. */
const LEGACY_USERS = ["ghilas", "kenza"];

function Step({ done, title, children }: { done: boolean; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3 py-3">
      {done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-label="Fait" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-stone-300" aria-label="À faire" />}
      <div className="flex-1 text-sm">
        <div className={done ? "font-medium text-stone-500" : "font-medium"}>{title}</div>
        {children && <div className="mt-1 space-y-2 text-stone-600 dark:text-stone-300">{children}</div>}
      </div>
    </li>
  );
}

export function BasculeCard({ members }: { members: Member[] }) {
  const { user } = useAuth();
  const b = useBascule();
  const install = useInstallPrompt();
  const products = useCollection<Product>("products");
  const materials = useCollection<Material>("materials");
  const workers = useCollection<Worker>("workers");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "danger"; text: string } | null>(null);

  const missing = LEGACY_USERS.filter((u) => !members.some((m) => m.username === u && m.active));
  const legacyCosts = [...products.items, ...materials.items].filter((a) => a.cost !== undefined).length;
  const legacyPay = workers.items.filter((w) => w.daily_rate !== undefined).length;

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setMsg(null);
    try { setMsg({ tone: "info", text: await fn() }); }
    catch (e) { setMsg({ tone: "danger", text: authErrorMessage(e) }); }
    finally { setBusy(false); }
  };

  return (
    <Card className="mb-6">
      <h2 className="font-semibold">Remplacement de l'ancien ERP Windows</h2>
      <p className="mb-2 text-sm text-stone-500">À suivre dans l'ordre. Les étapes 4 à 6 se font le jour de la bascule, une fois l'ancien logiciel fermé sur tous les PC.</p>
      <ol className="divide-y divide-stone-100 dark:divide-stone-800">
        <Step done={missing.length === 0} title="1. Un compte dans le nouvel ERP pour chaque utilisateur de l'ancien">
          {missing.length > 0
            ? <p>Sans compte : <strong>{missing.join(", ")}</strong>. Créez-les avec le bouton « Nouvel utilisateur » ci-dessus.</p>
            : <p>Tous les utilisateurs de l'ancien ERP ont leur compte.</p>}
        </Step>
        <Step done={install.installed} title="2. Installer Kuvam ERP sur chaque PC (icône sur le bureau)">
          <p>Sur chaque PC, ouvrez https://kuvam-gestion-ff01d.web.app dans Chrome ou Edge, connectez-vous, puis cliquez sur « Installer » en haut de l'écran
            (ou sur l'icône d'installation dans la barre d'adresse). Chaque PC reçoit sa lettre (numérotation des documents) à la première connexion.</p>
          {install.available && <Button variant="secondary" onClick={install.install}><MonitorDown className="h-4 w-4" aria-hidden />Installer sur cet ordinateur</Button>}
        </Step>
        <Step done={false} title="3. Période de double saisie (conseillé : une semaine)">
          <p>Saisissez les nouvelles commandes, factures et ventes dans le nouvel ERP. Vérifiez stocks et montants dus. L'ancien logiciel ne sert plus qu'en consultation.</p>
        </Step>
        <Step done={!!b.legacyStopped} title="4. Fermer l'ancien ERP Windows sur tous les PC">
          {b.legacyStopped
            ? <p>Déclaré arrêté le {formatDateFr(b.legacyStopped)}. <button className="underline" disabled={busy} onClick={() => run(async () => { await declareLegacyStopped(user!.uid, false); return "Ancien ERP déclaré relancé."; })}>Annuler</button></p>
            : <>
                <p>Fermez le logiciel, retirez son raccourci du bureau et du démarrage automatique. Ensuite seulement, cliquez :</p>
                <Button variant="secondary" disabled={busy} onClick={() => window.confirm("Confirmez-vous que l'ancien ERP Windows est fermé sur TOUS les PC ?") && run(async () => { await declareLegacyStopped(user!.uid, true); return "Ancien ERP déclaré arrêté."; })}>L'ancien ERP est arrêté partout</Button>
              </>}
        </Step>
        <Step done={!!b.costsMoved} title="5. Mettre les coûts de revient à l'abri">
          {b.costsMoved
            ? <p>Fait le {formatDateFr(b.costsMoved)} : seuls l'administration et la comptabilité voient les coûts.</p>
            : <>
                <p>{legacyCosts} fiche(s) d'article contiennent encore leur coût, lisible par tous les comptes. Ils seront rangés à part (réservés à ADMIN et COMPTABILITÉ) et retirés des fiches.
                  L'ancien ERP ne verra plus les coûts : à faire seulement après l'étape 4.</p>
                <Button variant="secondary" disabled={busy || !b.legacyStopped || products.loading || materials.loading}
                  onClick={() => window.confirm("Déplacer les coûts hors des fiches articles ?") && run(async () => `${await moveCosts(products.items, materials.items, user!.uid)} coût(s) mis à l'abri.`)}>
                  Mettre les coûts à l'abri
                </Button>
              </>}
        </Step>
        <Step done={!!b.payMoved} title="6. Mettre les salaires à l'abri">
          {b.payMoved
            ? <p>Fait le {formatDateFr(b.payMoved)} : seuls l'administration et la comptabilité voient les taux journaliers.</p>
            : <>
                <p>{legacyPay} fiche(s) d'employé contiennent encore leur taux journalier. L'application de pointage Android lit aussi ces fiches :
                  vérifiez d'abord qu'elle n'affiche pas les salaires (sinon elle ne les affichera plus).</p>
                <Button variant="secondary" disabled={busy || !b.legacyStopped || workers.loading}
                  onClick={() => window.confirm("Déplacer les taux journaliers hors des fiches employés ?") && run(async () => `${await movePay(workers.items, user!.uid)} taux mis à l'abri.`)}>
                  Mettre les salaires à l'abri
                </Button>
              </>}
        </Step>
        <Step done={false} title="7. Couper l'accès de l'ancien logiciel (clé d'administration)">
          <p>L'ancien ERP entre dans la base avec une clé d'administration (fichier de clé sur les PC), qui passe outre toutes les règles de sécurité.
            Une fois la bascule terminée, cette clé doit être supprimée dans la console Google Cloud (Comptes de service). À faire avec Claude, sur votre confirmation.</p>
        </Step>
      </ol>
      {msg && <div className="mt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
    </Card>
  );
}

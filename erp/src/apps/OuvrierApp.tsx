// Kuvam Atelier : téléphone de l'atelier (partagé, on scanne son badge) ou téléphone personnel d'un ouvrier.

import { useAuth } from "../auth/AuthProvider";
import { canAccess } from "../auth/roles";
import { AtelierPage } from "../pages/production/AtelierPage";
import { Empty, MobileShell } from "./MobileShell";

export function OuvrierApp() {
  const { role } = useAuth();
  return (
    <MobileShell title="Kuvam Atelier" icon="/icon-atelier.svg" accent="bg-green-800">
      {canAccess(role, "atelier")
        ? <AtelierPage embedded />
        : <Empty>Ce compte n'a pas accès à l'atelier. Connectez le téléphone avec le compte de l'atelier.</Empty>}
    </MobileShell>
  );
}

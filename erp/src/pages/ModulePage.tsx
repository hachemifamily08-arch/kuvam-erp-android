import { Construction } from "lucide-react";
import { Card, PageHeader } from "../components/ui";
import type { NavItem } from "../layout/navigation";

/** Module pas encore développé : indique à quelle étape il arrive. */
export function ModulePage({ item }: { item: NavItem }) {
  return (
    <>
      <PageHeader title={item.label} description={item.description} />
      <Card className="flex flex-col items-center gap-3 py-14 text-center">
        <Construction className="h-10 w-10 text-amber-500" aria-hidden />
        <p className="font-medium">Ce module arrive à l'étape {item.stage}.</p>
        <p className="max-w-md text-sm text-stone-500">Vos données existantes dans Firebase seront affichées ici dès que le module sera prêt.</p>
      </Card>
    </>
  );
}

export function NotFoundPage() {
  return (
    <Card className="py-14 text-center">
      <p className="font-medium">Page introuvable.</p>
    </Card>
  );
}

export function ForbiddenPage() {
  return (
    <Card className="py-14 text-center">
      <p className="font-medium">Vous n'avez pas accès à ce module.</p>
      <p className="mt-1 text-sm text-stone-500">Demandez à l'administrateur si vous en avez besoin.</p>
    </Card>
  );
}

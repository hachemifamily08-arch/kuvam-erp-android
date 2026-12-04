import { dzd, seesMoney, type Me, type Task } from "../api";
import { useData } from "../useData";
import { Alert, Card, Loading, PageTitle } from "../ui";

interface Dash { open: { status: string; n: number }[]; late: number; month: { orders: number; total: number | null }; shop: { nouvelles: number; confirmees: number; expediees: number; ca_mois: number | null; commandes_mois: number } | null }

export function Dashboard({ me, go }: { me: Me; go: (p: string) => void }) {
  const { data, error } = useData<Dash>("/dashboard");
  const tasks = useData<Task[]>("/tasks");
  const n = (s: string) => data?.open.find((x) => x.status === s)?.n ?? 0;
  const today = new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
  const todayTasks = (tasks.data ?? []).filter((t) => t.planned_start.startsWith(today) || t.status === "En cours");
  const Stat = ({ label, value, tone, to }: { label: string; value: string | number; tone?: string; to?: string }) => (
    <button onClick={() => to && go(to)} className="rounded-xl bg-white p-4 text-left ring-1 ring-stone-200 hover:ring-amber-400">
      <div className="text-xs text-stone-500">{label}</div><div className={`text-2xl font-bold ${tone ?? ""}`}>{value}</div>
    </button>
  );
  return (
    <>
      <PageTitle title={`Bonjour ${me.name.split(" ")[0]}`} />
      {error && <Alert>{error}</Alert>}
      {!data ? <Loading /> : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="À confirmer" value={n("Nouvelle")} to="/commandes" />
            <Stat label="En attente matière" value={n("En attente matière")} tone={n("En attente matière") ? "text-red-600" : ""} to="/matieres" />
            <Stat label="En attente (poste occupé)" value={n("En attente")} tone={n("En attente") ? "text-amber-700" : ""} to="/planning" />
            <Stat label="En fabrication / planifiées" value={n("En fabrication") + n("Planifiée")} to="/planning" />
            <Stat label="Prêtes à livrer" value={n("Prête")} tone="text-emerald-700" to="/commandes" />
            <Stat label="En retard" value={data.late} tone={data.late ? "text-red-600" : ""} to="/commandes" />
            {seesMoney(me.role) && <Stat label="Ventes du mois" value={dzd(data.month.total)} />}
            <Stat label="Commandes du mois" value={data.month.orders} />
          </div>
          {data.shop && (
            <Card className="mb-6">
              <div className="mb-2 font-semibold">Boutique en ligne</div>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div>Nouvelles : <strong>{data.shop.nouvelles ?? 0}</strong></div><div>Confirmées : <strong>{data.shop.confirmees ?? 0}</strong></div>
                <div>Expédiées : <strong>{data.shop.expediees ?? 0}</strong></div>{seesMoney(me.role) && <div>CA du mois : <strong>{dzd(data.shop.ca_mois)}</strong></div>}
              </div>
            </Card>
          )}
          <h2 className="mb-2 text-sm font-semibold uppercase text-stone-500">Atelier aujourd'hui</h2>
          {!todayTasks.length ? <p className="text-sm text-stone-500">Rien de prévu aujourd'hui.</p> : (
            <div className="space-y-1">{todayTasks.map((t) => (
              <div key={t.id} className="rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-stone-200">
                <span className="text-stone-500">{t.planned_start.slice(11, 16)}</span> · <strong>{t.workstation_name}</strong> · {t.step_name} — {t.line_label} × {t.qty}
                <span className={`ml-2 text-xs ${t.status === "Faite" ? "text-emerald-700" : t.status === "En cours" ? "text-amber-700" : "text-stone-500"}`}>{t.status}</span>
              </div>))}
            </div>
          )}
        </>
      )}
    </>
  );
}

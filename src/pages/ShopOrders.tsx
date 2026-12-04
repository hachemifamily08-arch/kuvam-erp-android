import { useState } from "react";
import { dzd, type Me, type ShopOrder } from "../api";
import { useData } from "../useData";
import { Alert, Badge, Empty, Loading, PageTitle } from "../ui";

const F = [["", "Toutes"], ["nouvelle", "Nouvelles"], ["confirmee", "Confirmées"], ["expediee", "Expédiées"], ["livree", "Livrées"]] as const;

export function ShopOrders({ me }: { me: Me }) {
  const [st, setSt] = useState("");
  const { data, error } = useData<ShopOrder[]>(`/shop/orders${st ? `?statut=${st}` : ""}`);
  return (
    <>
      <PageTitle title="Boutique en ligne" sub="Commandes passées sur kuvam-decoration.com (lecture seule pour l'instant)." />
      <div className="mb-4 flex flex-wrap gap-2">{F.map(([k, l]) => <button key={k} onClick={() => setSt(k)} className={`rounded-full px-3 py-1 text-sm ${st === k ? "bg-stone-900 text-white" : "bg-white ring-1 ring-stone-300"}`}>{l}</button>)}</div>
      {error && <Alert>{error}</Alert>}
      {!data ? (!error && <Loading />) : !data.length ? <Empty>Aucune commande.</Empty> : (
        <div className="space-y-2">{data.map((o) => (
          <div key={o.id} className="rounded-xl bg-white p-4 ring-1 ring-stone-200">
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{o.reference}</span><Badge status={o.statut_fr} /><span className="text-sm">{o.client_nom}</span>
              <a href={`tel:${o.client_tel}`} className="text-sm text-amber-700">{o.client_tel}</a><span className="ml-auto font-semibold">{me.role !== "ATELIER" ? dzd(o.total) : ""}</span></div>
            <div className="mt-1 text-sm text-stone-600">{o.articles}</div>
            <div className="text-xs text-stone-500">{o.wilaya_nom} · {o.commune_nom} · {o.type_livraison === "stopdesk" ? "Stop desk" : "Domicile"} · {o.cree_le.slice(0, 16).replace("T", " ")}{o.tracking ? ` · suivi ${o.tracking}` : ""}</div>
          </div>))}
        </div>
      )}
    </>
  );
}

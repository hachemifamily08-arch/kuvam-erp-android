import { useState } from "react";
import { createBrowserRouter, RouterProvider, type RouteObject } from "react-router";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import { canAccess } from "./auth/roles";
import { getLocalDevice, type LocalDevice } from "./data/device";
import { AppLayout } from "./layout/AppLayout";
import { NAV_ITEMS, type NavItem } from "./layout/navigation";
import { LoginPage } from "./pages/LoginPage";
import { DeviceSetupPage, LoadingPage, NoAccessPage } from "./pages/StatusPages";
import { DashboardPage } from "./pages/DashboardPage";
import { ForbiddenPage, ModulePage, NotFoundPage } from "./pages/ModulePage";
import { SettingsPage } from "./pages/settings/SettingsPage";
import { AccountPage } from "./pages/AccountPage";
import { ClientsPage } from "./pages/clients/ClientsPage";
import { SuppliersPage } from "./pages/suppliers/SuppliersPage";
import { ArticlesPage } from "./pages/articles/ArticlesPage";
import { PersonnelPage } from "./pages/personnel/PersonnelPage";
import { QuotesPage } from "./pages/sales/QuotesPage";
import { OrdersPage } from "./pages/sales/OrdersPage";
import { InvoicesPage } from "./pages/sales/InvoicesPage";
import { PaymentsPage } from "./pages/sales/PaymentsPage";
import { RetailPage } from "./pages/sales/RetailPage";
import { ProductionPage } from "./pages/production/ProductionPage";
import { PrintPage } from "./pages/print/PrintPage";
import { PrintBadges, PrintOrderCutList, PrintProductParts } from "./pages/print/PrintExtras";
import { AtelierPage } from "./pages/production/AtelierPage";
import { PurchasesPage } from "./pages/purchases/PurchasesPage";
import { currentApp } from "./apps/appInfo";
import { PatronApp } from "./apps/PatronApp";
import { OuvrierApp } from "./apps/OuvrierApp";

/** Affiche le module seulement si le rôle y a accès. */
function Guard({ item, children }: { item: NavItem; children: React.ReactNode }) {
  const { role } = useAuth();
  return canAccess(role, item.key) ? <>{children}</> : <ForbiddenPage />;
}

const pageFor = (item: NavItem) => {
  if (item.key === "dashboard") return <DashboardPage />;
  if (item.key === "parametres") return <SettingsPage />;
  if (item.key === "clients") return <ClientsPage />;
  if (item.key === "fournisseurs") return <SuppliersPage />;
  if (item.key === "articles") return <ArticlesPage />;
  if (item.key === "personnel") return <PersonnelPage />;
  if (item.key === "devis") return <QuotesPage />;
  if (item.key === "commandes") return <OrdersPage />;
  if (item.key === "factures") return <InvoicesPage />;
  if (item.key === "paiements") return <PaymentsPage />;
  if (item.key === "ventes") return <RetailPage />;
  if (item.key === "fabrication") return <ProductionPage />;
  if (item.key === "atelier") return <AtelierPage />;
  if (item.key === "achats") return <PurchasesPage />;
  return <ModulePage item={item} />;
};

const router = createBrowserRouter([
  { path: "/imprimer/badges", element: <PrintBadges /> },
  { path: "/imprimer/pieces/:id", element: <PrintProductParts /> },
  { path: "/imprimer/debit/:id", element: <PrintOrderCutList /> },
  { path: "/imprimer/:kind/:id", element: <PrintPage /> },
  {
    path: "/",
    element: <AppLayout />,
    children: [
      ...NAV_ITEMS.map((item): RouteObject =>
        item.path === "/"
          ? { index: true, element: <Guard item={item}>{pageFor(item)}</Guard> }
          : { path: item.path.slice(1), element: <Guard item={item}>{pageFor(item)}</Guard> },
      ),
      { path: "compte", element: <AccountPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

function Gate() {
  const { status } = useAuth();
  const [device, setDevice] = useState<LocalDevice | null>(() => getLocalDevice());
  if (status === "loading") return <LoadingPage />;
  if (status === "signedOut") return <LoginPage />;
  if (status !== "ready") return <NoAccessPage />;
  if (!device) return <DeviceSetupPage onDone={setDevice} />;
  // Applications téléphone : même compte, même base, écrans simplifiés.
  const app = currentApp();
  if (app === "patron") return <PatronApp />;
  if (app === "ouvrier") return <OuvrierApp />;
  return <RouterProvider router={router} />;
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}

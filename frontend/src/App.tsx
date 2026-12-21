import { Routes, Route, Navigate } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { ProtectedRoute } from "./components/RoleGuard";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ProductsPage } from "./pages/ProductsPage";
import { ProductDetailPage } from "./pages/ProductDetailPage";
import { InventoriesPage } from "./pages/InventoriesPage";
import { ReplenishmentPage } from "./pages/ReplenishmentPage";
import { InventoryDetailPage } from "./pages/InventoryDetailPage";
import { CategoriesPage } from "./pages/CategoriesPage";
import { UnitsPage } from "./pages/UnitsPage";
import { SuppliersPage } from "./pages/SuppliersPage";
import { PurchaseOrdersPage } from "./pages/PurchaseOrdersPage";
import { PurchaseOrderDetailPage } from "./pages/PurchaseOrderDetailPage";
import { PurchaseOrderPrintPage } from "./pages/PurchaseOrderPrintPage";
import { PurchaseOrderReceptionPrintPage } from "./pages/PurchaseOrderReceptionPrintPage";
import { SaleReceiptPrintPage } from "./pages/SaleReceiptPrintPage";
import { SaleTicketPrintPage } from "./pages/SaleTicketPrintPage";
import { ClientsPage } from "./pages/ClientsPage";
import { ClientDetailPage } from "./pages/ClientDetailPage";
import { SalesPage } from "./pages/SalesPage";
import { SalesHistoryPage } from "./pages/SalesHistoryPage";
import { PromotionsPage } from "./pages/PromotionsPage";
import { ServicesPage } from "./pages/ServicesPage";
import { AnimalDetailPage } from "./pages/AnimalDetailPage";
import { StockMovementsPage } from "./pages/StockMovementsPage";
import { UsersPage } from "./pages/UsersPage";
import { ConnectionsPage } from "./pages/ConnectionsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { LocationsPage } from "./pages/LocationsPage";
import { StockTransfersPage } from "./pages/StockTransfersPage";
import { CashSessionPage } from "./pages/CashSessionPage";
import { ExpensesPage } from "./pages/ExpensesPage";
import { ExpenseReportPage } from "./pages/ExpenseReportPage";
import { RecurringExpensesPage } from "./pages/RecurringExpensesPage";
import { ExpenseCategoriesPage } from "./pages/ExpenseCategoriesPage";
import { GuidePage } from "./pages/GuidePage";

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/commandes/:id/imprimer"
        element={
          <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
            <PurchaseOrderPrintPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/commandes/:id/reception/imprimer"
        element={
          <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
            <PurchaseOrderReceptionPrintPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ventes/:id/imprimer"
        element={
          <ProtectedRoute>
            <SaleReceiptPrintPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ventes/:id/ticket"
        element={
          <ProtectedRoute>
            <SaleTicketPrintPage />
          </ProtectedRoute>
        }
      />
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/produits" element={<ProductsPage />} />
        <Route path="/produits/:id" element={<ProductDetailPage />} />
        <Route
          path="/categories"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <CategoriesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/unites"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <UnitsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/fournisseurs"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <SuppliersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/commandes"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <PurchaseOrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/commandes/:id"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <PurchaseOrderDetailPage />
            </ProtectedRoute>
          }
        />
        <Route path="/clients" element={<ClientsPage />} />
        <Route path="/clients/:id" element={<ClientDetailPage />} />
        <Route path="/animaux/:id" element={<AnimalDetailPage />} />
        <Route path="/soins" element={<ServicesPage />} />
        <Route path="/ventes" element={<SalesPage />} />
        <Route path="/historique-ventes" element={<SalesHistoryPage />} />
        <Route path="/caisse" element={<CashSessionPage />} />
        <Route
          path="/promotions"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <PromotionsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/depenses" element={<ExpensesPage />} />
        <Route path="/depenses/rapport" element={<ExpenseReportPage />} />
        <Route
          path="/depenses/recurrentes"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <RecurringExpensesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/categories-depenses"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <ExpenseCategoriesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reapprovisionnement"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <ReplenishmentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/inventaires"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <InventoriesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/inventaires/:id"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <InventoryDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mouvements-stock"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <StockMovementsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/emplacements"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <LocationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/transferts-stock"
          element={
            <ProtectedRoute roles={["ADMIN", "MODERATOR"]}>
              <StockTransfersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/utilisateurs"
          element={
            <ProtectedRoute roles={["ADMIN"]}>
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/connexions"
          element={
            <ProtectedRoute roles={["ADMIN"]}>
              <ConnectionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/parametres"
          element={
            <ProtectedRoute roles={["ADMIN"]}>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/guide" element={<GuidePage />} />
        {/* Ancienne adresse de la page Aide */}
        <Route path="/aide" element={<Navigate to="/guide" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default App;

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import MainLayout from './layouts/MainLayout';
import Login from './pages/Login';
import ComingSoon from './pages/ComingSoon';
import InventoryPage from './pages/inventory/InventoryPage';
import InventoryCountList from './pages/inventory/InventoryCountList';
import InventoryCountDetail from './pages/inventory/InventoryCountDetail';
import RolesPage from './pages/accounts/RolesPage';
import UsersPage from './pages/accounts/UsersPage';
import PricingPage from './pages/pricing/PricingPage';
import CustomersPage from './pages/customers/CustomersPage';
import SalesPage from './pages/sales/SalesPage';
import ContractsPage from './pages/contracts/ContractsPage';
import FinancePage from './pages/finance/FinancePage';
import ExpensesPage from './pages/expenses/ExpensesPage';

function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function PermissionRoute({ permission, children }) {
  const { user, hasPermission } = useAuth();
  if (!user) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Yuklanmoqda...
      </div>
    );
  }
  const allowed = Array.isArray(permission)
    ? permission.some((code) => hasPermission(code))
    : hasPermission(permission);
  if (!allowed) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center">
        <h3 className="text-sm font-semibold text-red-800">Ruxsat yo&apos;q</h3>
        <p className="mt-1 text-xs text-red-700">
          Sizda ushbu bo&apos;limni ko&apos;rish uchun yetarli huquq mavjud emas.
        </p>
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              element={
                <ProtectedRoute>
                  <MainLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<Navigate to="/inventory" replace />} />
              <Route path="/inventory" element={<InventoryPage />} />
              <Route path="/inventory/counts" element={<InventoryCountList />} />
              <Route path="/inventory/counts/:id" element={<InventoryCountDetail />} />
              <Route
                path="/pricing"
                element={
                  <PermissionRoute permission="pricing.view">
                    <PricingPage />
                  </PermissionRoute>
                }
              />
              <Route
                path="/customers"
                element={
                  <PermissionRoute permission="customers.view">
                    <CustomersPage />
                  </PermissionRoute>
                }
              />
              <Route
                path="/sales"
                element={
                  <PermissionRoute permission={['sales.view', 'sales.create']}>
                    <SalesPage />
                  </PermissionRoute>
                }
              />
              <Route
                path="/contracts"
                element={
                  <PermissionRoute permission="contracts.view">
                    <ContractsPage />
                  </PermissionRoute>
                }
              />
              <Route
                path="/finance"
                element={
                  <PermissionRoute permission="finance.view_cash">
                    <FinancePage />
                  </PermissionRoute>
                }
              />
              <Route
                path="/expenses"
                element={
                  <PermissionRoute permission={['expenses.view', 'expenses.create']}>
                    <ExpensesPage />
                  </PermissionRoute>
                }
              />
              <Route
                path="/users"
                element={
                  <PermissionRoute permission="accounts.manage_users">
                    <UsersPage />
                  </PermissionRoute>
                }
              />
              <Route
                path="/roles"
                element={
                  <PermissionRoute permission="accounts.manage_roles">
                    <RolesPage />
                  </PermissionRoute>
                }
              />
              <Route path="/coming-soon/:section" element={<ComingSoon />} />
            </Route>
            <Route path="*" element={<Navigate to="/inventory" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  Shield,
  ShoppingCart,
  Tag,
  User,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCompany } from '../context/CompanyContext';

export const ACTIVE_MENU_ITEMS = [
  {
    label: 'Dashboard',
    path: '/dashboard',
    icon: LayoutDashboard,
    exact: true,
    permission: 'reports.view_dashboard',
  },
  {
    label: 'Hisobotlar',
    path: '/reports',
    icon: BarChart3,
    exact: true,
    permission: [
      'reports.view_pnl',
      'reports.view_debtors',
      'reports.view_inventory',
      'reports.view_sales_performance',
    ],
  },
  { label: 'Omborlar', path: '/inventory', icon: Package, exact: true },
  { label: 'Sanoq', path: '/inventory/counts', icon: ClipboardCheck, exact: false },
  {
    label: 'Sotish narxlari',
    path: '/pricing',
    icon: Tag,
    exact: true,
    permission: 'pricing.view',
  },
  {
    label: 'Mijozlar',
    path: '/customers',
    icon: Users,
    exact: true,
    permission: 'customers.view',
  },
  {
    label: 'Naqd savdo',
    path: '/sales',
    icon: ShoppingCart,
    exact: true,
    permission: ['sales.view', 'sales.create'],
  },
  {
    label: 'Shartnomalar',
    path: '/contracts',
    icon: FileText,
    exact: true,
    permission: 'contracts.view',
  },
  {
    label: 'Kassa amaliyotlari',
    path: '/finance',
    icon: Wallet,
    exact: true,
    permission: 'finance.view_cash',
  },
  {
    label: 'Xarajat',
    path: '/expenses',
    icon: Receipt,
    exact: true,
    permission: ['expenses.view', 'expenses.create'],
  },
  {
    label: 'Xodimlar',
    path: '/users',
    icon: UserCog,
    exact: true,
    permission: 'accounts.manage_users',
  },
  {
    label: 'Huquqlarni boshqarish',
    path: '/roles',
    icon: Shield,
    exact: true,
    permission: 'accounts.manage_roles',
  },
  {
    label: 'Sozlamalar',
    path: '/settings',
    icon: Settings,
    exact: true,
    permission: [
      'settings.view',
      'settings.manage',
      'audit.view',
      'audit.manage_backups',
    ],
  },
];

export const UPCOMING_MENU_ITEMS = [];

function getPageTitle(pathname) {
  if (pathname === '/dashboard') return 'Dashboard';
  if (pathname === '/reports') return 'Hisobotlar';
  if (pathname === '/inventory') return 'Omborlar';
  if (pathname === '/inventory/counts') return 'Sanoq (Inventarizatsiya)';
  if (pathname.startsWith('/inventory/counts/')) return 'Sanoq tafsilotlari';
  if (pathname === '/pricing') return 'Sotish narxlari';
  if (pathname === '/customers') return 'Mijozlar';
  if (pathname === '/sales') return 'Naqd savdo';
  if (pathname === '/contracts') return 'Shartnomalar';
  if (pathname === '/finance') return 'Kassa amaliyotlari';
  if (pathname === '/expenses') return 'Xarajat';
  if (pathname === '/users') return 'Xodimlar';
  if (pathname === '/roles') return 'Huquqlarni boshqarish';
  if (pathname === '/settings') return 'Sozlamalar';
  const upcoming = UPCOMING_MENU_ITEMS.find((item) => pathname === `/coming-soon/${item.slug}`);
  if (upcoming) return upcoming.label;
  return 'ERPLite';
}

export default function MainLayout() {
  const { username, user, hasPermission, logout } = useAuth();
  const { companyName } = useCompany();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleActiveItems = ACTIVE_MENU_ITEMS.filter((item) => {
    if (!item.permission) return true;
    if (Array.isArray(item.permission)) {
      return item.permission.some((code) => hasPermission(code));
    }
    return hasPermission(item.permission);
  });

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const pageTitle = getPageTitle(location.pathname);

  const navContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-300 select-none">
      {/* Brand */}
      <div className="flex h-14 items-center justify-between border-b border-slate-800 px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white font-bold text-sm">
            {companyName.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white leading-tight">
              {companyName}
            </div>
            <div className="text-[11px] text-slate-400 leading-tight">ERP boshqaruvi</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Menyuni yopish"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div>
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Asosiy
          </div>
          <ul className="space-y-1">
            {visibleActiveItems.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.exact}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>

        {UPCOMING_MENU_ITEMS.length > 0 && (
          <div>
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Kelgusi bo&apos;limlar
            </div>
            <ul className="space-y-0.5">
              {UPCOMING_MENU_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.slug}>
                    <NavLink
                      to={`/coming-soon/${item.slug}`}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-md px-2.5 py-2 text-sm ${
                          isActive
                            ? 'bg-slate-800 text-white font-medium'
                            : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0 opacity-75" />
                        <span>{item.label}</span>
                      </span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>

      {/* Footer */}
      <div className="border-t border-slate-800 px-4 py-3 text-[11px] text-slate-500">
        ERPLite v1.0
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-60">
        {navContent}
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden bg-slate-900/50"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSidebarOpen(false);
          }}
        >
          <aside className="w-60 h-full">{navContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col lg:pl-60 min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Menyuni ochish"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-semibold text-slate-900">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700">
              <User className="h-3.5 w-3.5 text-slate-500" />
              <span>{username || 'Foydalanuvchi'}</span>
              {user?.role_name && (
                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200">
                  {user.role_name}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Chiqish</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

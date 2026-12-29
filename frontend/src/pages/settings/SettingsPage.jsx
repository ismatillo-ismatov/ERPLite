import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  DatabaseBackup,
  ListChecks,
  ReceiptText,
  ScrollText,
  Warehouse,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import AuditLogsTab from './components/AuditLogsTab';
import BackupsTab from './components/BackupsTab';
import BranchesTab from './components/BranchesTab';
import CompanyTab from './components/CompanyTab';
import ReferencesTab from './components/ReferencesTab';
import WarehousesTab from './components/WarehousesTab';

export default function SettingsPage() {
  const { hasPermission } = useAuth();
  const canViewSettings =
    hasPermission('settings.view') || hasPermission('settings.manage');
  const canManageSettings = hasPermission('settings.manage');
  const canManageReferences =
    canManageSettings || hasPermission('inventory.manage');
  const canViewAudit = hasPermission('audit.view');
  const canManageBackups = hasPermission('audit.manage_backups');

  const visibleTabs = useMemo(() => {
    const list = [];
    if (canViewSettings) {
      list.push(
        { key: 'company', label: 'Kompaniya va Chek', icon: ReceiptText },
        { key: 'branches', label: 'Filiallar', icon: Building2 },
        { key: 'warehouses', label: 'Omborlar', icon: Warehouse },
        { key: 'references', label: "Ma'lumotnomalar", icon: ListChecks }
      );
    }
    if (canViewAudit) {
      list.push({ key: 'audit', label: 'Audit jurnali', icon: ScrollText });
    }
    if (canManageBackups) {
      list.push({
        key: 'backups',
        label: 'Zaxira nusxa (Backup)',
        icon: DatabaseBackup,
      });
    }
    return list;
  }, [canViewSettings, canViewAudit, canManageBackups]);

  const [activeTab, setActiveTab] = useState(() => visibleTabs[0]?.key || 'company');

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === activeTab)) {
      setActiveTab(visibleTabs[0].key);
    }
  }, [visibleTabs, activeTab]);

  if (visibleTabs.length === 0) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center">
        <h3 className="text-sm font-semibold text-red-800">Ruxsat yo&apos;q</h3>
        <p className="mt-1 text-xs text-red-700">
          Sizda sozlamalar bo&apos;limini ko&apos;rish uchun ruxsat mavjud emas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-t-lg border-b border-slate-200 bg-white px-2 pt-2 shadow-xs">
        <nav className="flex flex-wrap gap-1" aria-label="Sozlamalar bo'limlari">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div>
        {activeTab === 'company' && canViewSettings && (
          <CompanyTab canManage={canManageSettings} />
        )}
        {activeTab === 'branches' && canViewSettings && (
          <BranchesTab canManage={canManageSettings} />
        )}
        {activeTab === 'warehouses' && canViewSettings && (
          <WarehousesTab canManage={canManageSettings} />
        )}
        {activeTab === 'references' && canViewSettings && (
          <ReferencesTab canManage={canManageReferences} />
        )}
        {activeTab === 'audit' && canViewAudit && <AuditLogsTab />}
        {activeTab === 'backups' && canManageBackups && <BackupsTab />}
      </div>
    </div>
  );
}

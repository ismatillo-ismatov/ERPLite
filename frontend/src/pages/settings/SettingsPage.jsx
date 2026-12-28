import { useState } from 'react';
import { Building2, ListChecks, ReceiptText, Warehouse } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import BranchesTab from './components/BranchesTab';
import CompanyTab from './components/CompanyTab';
import ReferencesTab from './components/ReferencesTab';
import WarehousesTab from './components/WarehousesTab';

const TABS = [
  { key: 'company', label: 'Kompaniya va Chek', icon: ReceiptText },
  { key: 'branches', label: 'Filiallar', icon: Building2 },
  { key: 'warehouses', label: 'Omborlar', icon: Warehouse },
  { key: 'references', label: "Ma'lumotnomalar", icon: ListChecks },
];

export default function SettingsPage() {
  const { hasPermission } = useAuth();
  const canManageSettings = hasPermission('settings.manage');
  const canManageReferences =
    canManageSettings || hasPermission('inventory.manage');

  const [activeTab, setActiveTab] = useState('company');

  return (
    <div className="space-y-4">
      <div className="rounded-t-lg border-b border-slate-200 bg-white px-2 pt-2 shadow-xs">
        <nav className="flex flex-wrap gap-1" aria-label="Sozlamalar bo'limlari">
          {TABS.map((tab) => {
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
        {activeTab === 'company' && <CompanyTab canManage={canManageSettings} />}
        {activeTab === 'branches' && <BranchesTab canManage={canManageSettings} />}
        {activeTab === 'warehouses' && <WarehousesTab canManage={canManageSettings} />}
        {activeTab === 'references' && (
          <ReferencesTab canManage={canManageReferences} />
        )}
      </div>
    </div>
  );
}

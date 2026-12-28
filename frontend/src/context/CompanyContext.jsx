import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getCompanySettings } from '../api/settings';
import { useAuth } from './AuthContext';

const CompanyContext = createContext(null);

export function CompanyProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(false);

  const refreshCompany = useCallback(async () => {
    if (!isAuthenticated) {
      setCompany(null);
      return null;
    }
    setLoading(true);
    try {
      const data = await getCompanySettings();
      setCompany(data);
      return data;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setCompany(null);
      return;
    }
    refreshCompany();
  }, [isAuthenticated, refreshCompany]);

  const companyName = company?.company_name?.trim() || 'ERPLite';

  return (
    <CompanyContext.Provider
      value={{
        company,
        companyName,
        loading,
        setCompany,
        refreshCompany,
      }}
    >
      {children}
    </CompanyContext.Provider>
  );
}

export function useCompany() {
  const ctx = useContext(CompanyContext);
  if (!ctx) throw new Error('useCompany must be used inside CompanyProvider');
  return ctx;
}

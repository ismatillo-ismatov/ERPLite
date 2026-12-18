import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  clearAuthStorage,
  getAccessToken,
  getStoredUser,
  getStoredUsername,
  setAuthStorage,
  setStoredUser,
} from '../api/client';
import { getCurrentUser, loginRequest } from '../api/inventory';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(getAccessToken()));
  const [user, setUser] = useState(() => getStoredUser());
  const [username, setUsername] = useState(
    () => getStoredUser()?.username || getStoredUsername()
  );

  const refreshUser = useCallback(async () => {
    const me = await getCurrentUser();
    setStoredUser(me);
    setUser(me);
    setUsername(me?.username || '');
    return me;
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    getCurrentUser()
      .then((me) => {
        if (!active) return;
        setStoredUser(me);
        setUser(me);
        if (me?.username) setUsername(me.username);
      })
      .catch(() => {
        // 401 handled by apiClient interceptor
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const login = useCallback(async (userInput, password) => {
    const data = await loginRequest(userInput, password);
    setAuthStorage({
      access: data.access,
      refresh: data.refresh,
      username: userInput,
    });

    try {
      const me = await getCurrentUser();
      setStoredUser(me);
      setUser(me);
      setUsername(me?.username || userInput);
      setIsAuthenticated(true);
      return { ...data, user: me };
    } catch (err) {
      clearAuthStorage();
      setUser(null);
      setUsername('');
      setIsAuthenticated(false);
      throw err;
    }
  }, []);

  const logout = useCallback(() => {
    clearAuthStorage();
    setUser(null);
    setUsername('');
    setIsAuthenticated(false);
  }, []);

  const permissions = useMemo(
    () => (Array.isArray(user?.permissions) ? user.permissions : []),
    [user]
  );

  const hasPermission = useCallback(
    (permCode) => permissions.includes(permCode),
    [permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        username,
        user,
        permissions,
        hasPermission,
        refreshUser,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

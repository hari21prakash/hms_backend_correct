import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AUTH_EXPIRED_EVENT, setAccessToken } from '../services/apiClient';
import { authService } from '../services/authService';
import type { AuthUser, RegisterRequest } from '../types/api';
import { rememberPortal } from '../utils/portal';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  loginPatient: (email: string, password: string) => Promise<void>;
  loginStaff: (role: string, email: string, password: string) => Promise<void>;
  register: (request: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const handleExpired = () => setUser(null);
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);

    const restoreSession = async () => {
      const savedToken = sessionStorage.getItem('hms.accessToken');
      if (savedToken) {
        setAccessToken(savedToken);
      }

      try {
        if (savedToken) {
          try {
            const userFromToken = await authService.me();
            if (active) setUser(userFromToken);
            return;
          } catch {
            // The saved token may be stale; fall back to the refresh-cookie flow below.
          }
        }

        // No (valid) access token in this tab: the HttpOnly refresh cookie can still restore the session,
        // e.g. after opening the app in a new tab or after the access token expired.
        const session = await authService.refresh();
        if (!active) return;
        setAccessToken(session.accessToken);
        setUser(session.user);
      } catch {
        if (active) {
          setAccessToken(null);
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void restoreSession();

    return () => {
      active = false;
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    };
  }, []);

  useEffect(() => {
    if (user) rememberPortal(user.role);
  }, [user]);

  const loginPatient = async (email: string, password: string) => {
    const session = await authService.loginPatient(email, password);
    setAccessToken(session.accessToken);
    setUser(session.user);
  };

  const loginStaff = async (role: string, email: string, password: string) => {
    const session = await authService.loginStaff(role, email, password);
    setAccessToken(session.accessToken);
    setUser(session.user);
  };

  const register = async (request: RegisterRequest) => {
    const session = await authService.register(request);
    setAccessToken(session.accessToken);
    setUser(session.user);
  };

  const logout = async () => {
    try {
      await authService.logout();
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  return <AuthContext.Provider value={{ user, loading, loginPatient, loginStaff, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider.');
  return context;
}
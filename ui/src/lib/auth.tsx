import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AuthResponse, AuthUser, UserRole } from "../types";
import { authApi, configureApiClient } from "./api";

interface StoredSession {
  accessToken?: string;
  expiresAt: number;
  user: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  hasRole: (...roles: UserRole[]) => boolean;
  login: (email: string, password: string) => Promise<void>;
  signUp: (payload: {
    name: string;
    email: string;
    password: string;
    profilePicture?: string | null;
  }) => Promise<void>;
  logout: () => void;
}

const STORAGE_KEY = "sso_session";
const AuthContext = createContext<AuthContextValue | null>(null);

const removeStoredSession = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
};

const loadSession = (): StoredSession | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (
      !parsed?.accessToken ||
      !parsed?.user ||
      typeof parsed.expiresAt !== "number" ||
      parsed.expiresAt <= Date.now()
    ) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const persistSession = (response: AuthResponse): StoredSession => {
  const session: StoredSession = {
    accessToken: response.accessToken,
    expiresAt: Date.now() + response.expiresIn * 1000,
    user: response.user,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
  return session;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = session?.accessToken ?? null;

  const logout = useCallback(() => {
    setSession(null);
    tokenRef.current = null;
    removeStoredSession();
    void authApi.logout().catch(() => {
      // ignore logout request errors
    });
  }, []);

  useEffect(() => {
    configureApiClient({
      getToken: () => tokenRef.current,
      onUnauthorized: logout,
    });
  }, [logout]);

  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      // 1. Prefer an active HttpOnly SSO session cookie if present
      try {
        const cookieSession = await authApi.me({ skipAuth: true });
        if (cancelled) return;
        removeStoredSession();
        tokenRef.current = null;
        setSession({
          expiresAt: Date.now() + cookieSession.expiresIn * 1000,
          user: cookieSession.user,
        });
        setIsLoading(false);
        return;
      } catch {
        // No valid cookie session; fall back to localStorage token if present
      }

      if (cancelled) return;

      const stored = loadSession();
      if (!stored?.accessToken) {
        setSession(null);
        tokenRef.current = null;
        setIsLoading(false);
        return;
      }

      tokenRef.current = stored.accessToken;
      try {
        const verified = await authApi.me({ skipAuth: false });
        if (cancelled) return;
        setSession({
          accessToken: stored.accessToken,
          expiresAt: Date.now() + verified.expiresIn * 1000,
          user: verified.user,
        });
      } catch {
        if (cancelled) return;
        setSession(null);
        tokenRef.current = null;
        removeStoredSession();
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void restoreSession();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    const remainingMs = session.expiresAt - Date.now();
    if (remainingMs <= 0) {
      logout();
      return;
    }
    const timer = window.setTimeout(logout, remainingMs);
    return () => window.clearTimeout(timer);
  }, [session, logout]);

  const login = useCallback(async (email: string, password: string) => {
    const response = await authApi.login({ email, password });
    setSession(persistSession(response));
  }, []);

  const signUp = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      profilePicture?: string | null;
    }) => {
      const response = await authApi.signUp(payload);
      setSession(persistSession(response));
    },
    [],
  );

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null;
    const roles = user?.roles ?? [];
    const hasRole = (...allowed: UserRole[]) =>
      allowed.some((role) => roles.includes(role));

    return {
      user,
      token: session?.accessToken ?? null,
      isAuthenticated: Boolean(user),
      isLoading,
      isAdmin: hasRole("admin", "superadmin"),
      isSuperAdmin: hasRole("superadmin"),
      hasRole,
      login,
      signUp,
      logout,
    };
  }, [session, isLoading, login, signUp, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

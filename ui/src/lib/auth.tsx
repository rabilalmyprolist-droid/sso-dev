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
  accessToken: string;
  expiresAt: number;
  user: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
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
  const [session, setSession] = useState<StoredSession | null>(loadSession);
  const tokenRef = useRef<string | null>(session?.accessToken ?? null);
  tokenRef.current = session?.accessToken ?? null;

  const logout = useCallback(() => {
    setSession(null);
    tokenRef.current = null;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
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
      isAdmin: hasRole("admin", "superadmin"),
      isSuperAdmin: hasRole("superadmin"),
      hasRole,
      login,
      signUp,
      logout,
    };
  }, [session, login, signUp, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

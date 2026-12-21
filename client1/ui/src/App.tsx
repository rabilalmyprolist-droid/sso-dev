import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AppWindow,
  Check,
  Copy,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

const TOKEN_STORAGE_KEY = "client1_access_token";
const STATE_STORAGE_KEY = "client1_sso_state";
const API_BASE = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

interface DecodedClaims {
  sub?: string;
  email?: string;
  name?: string;
  roles?: string[];
  clientId?: string;
  iat?: number;
  exp?: number;
  [key: string]: unknown;
}

interface ExchangeResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user: {
    id: number;
    name: string;
    email: string;
    roles: string[];
  };
}

const formatUnixTime = (value?: number): string => {
  if (typeof value !== "number") return "—";
  return new Date(value * 1000).toLocaleString();
};

const getInitials = (name?: string): string => {
  if (!name) return "U";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
};

async function fetchMe(token: string): Promise<DecodedClaims> {
  const response = await fetch(`${API_BASE}/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === "object" && "message" in data
        ? String((data as { message: unknown }).message)
        : `Failed to fetch user (${response.status})`;
    throw new Error(message);
  }

  return data as DecodedClaims;
}

export default function App() {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [claims, setClaims] = useState<DecodedClaims | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const handledCallbackRef = useRef(false);

  const clearSession = useCallback(() => {
    setToken(null);
    setClaims(null);
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const loadUser = useCallback(
    async (accessToken: string) => {
      setLoading(true);
      setError(null);
      setStatusMessage("Decoding token via GET /me...");
      try {
        const data = await fetchMe(accessToken);
        setClaims(data);
      } catch (err) {
        clearSession();
        setError(
          err instanceof Error
            ? err.message
            : "Session expired. Please sign in again.",
        );
      } finally {
        setLoading(false);
        setStatusMessage(null);
      }
    },
    [clearSession],
  );

  // Handle SSO callback (?code=...&state=...) on mount (guarded against StrictMode double-run)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const returnedState = params.get("state");

    if (!code) {
      if (token) {
        void loadUser(token);
      }
      return;
    }

    if (handledCallbackRef.current) return;
    handledCallbackRef.current = true;

    const exchange = async () => {
      setLoading(true);
      setError(null);
      setStatusMessage("Exchanging authorization code for access token...");

      const expectedState = sessionStorage.getItem(STATE_STORAGE_KEY);
      sessionStorage.removeItem(STATE_STORAGE_KEY);

      // Remove one-time code from address bar right away
      window.history.replaceState({}, "", "/");

      if (expectedState && returnedState !== expectedState) {
        setLoading(false);
        setStatusMessage(null);
        setError("Invalid SSO state parameter. Please try signing in again.");
        return;
      }

      try {
        const response = await fetch(`${API_BASE}/exchange-token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code }),
        });

        const data = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            data && typeof data === "object" && "message" in data
              ? String((data as { message: unknown }).message)
              : `Token exchange failed (${response.status})`;
          throw new Error(message);
        }

        const { accessToken } = data as ExchangeResponse;
        try {
          localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
        } catch {
          // ignore storage errors
        }
        setToken(accessToken);

        setStatusMessage("Fetching decoded user data from GET /me...");
        const meClaims = await fetchMe(accessToken);
        setClaims(meClaims);
      } catch (err) {
        clearSession();
        setError(
          err instanceof Error
            ? err.message
            : "Unable to complete SSO sign-in.",
        );
      } finally {
        setLoading(false);
        setStatusMessage(null);
      }
    };

    void exchange();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = () => {
    setError(null);
    const state = crypto.randomUUID();
    try {
      sessionStorage.setItem(STATE_STORAGE_KEY, state);
    } catch {
      // ignore storage errors
    }
    window.location.assign(`${API_BASE}/login?state=${encodeURIComponent(state)}`);
  };

  const handleCopyToken = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <AppWindow className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Client App 1
              </div>
              <div className="text-xs text-slate-500">SSO Test Client</div>
            </div>
          </div>

          {claims && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => token && void loadUser(token)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                />
                Refresh /me
              </button>
              <button
                type="button"
                onClick={clearSession}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12">
        {loading && !claims ? (
          <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
            <p className="mt-4 text-sm font-medium text-slate-700">
              {statusMessage || "Loading..."}
            </p>
          </div>
        ) : claims ? (
          <div className="space-y-6">
            {error && (
              <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Authenticated user card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-700">
                    {getInitials(claims.name)}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-lg font-semibold text-slate-900">
                        {claims.name || "Authenticated User"}
                      </h1>
                      {(claims.roles ?? []).map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium capitalize text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                        >
                          {role}
                        </span>
                      ))}
                    </div>
                    <p className="text-sm text-slate-500">
                      {claims.email || "—"}
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Authenticated via SSO
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
                <div>
                  <div className="text-xs font-medium text-slate-400">
                    User ID (sub)
                  </div>
                  <div className="mt-1 font-mono text-sm text-slate-800">
                    {claims.sub ?? "—"}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-400">
                    Client ID
                  </div>
                  <div className="mt-1 truncate font-mono text-xs text-slate-800">
                    {claims.clientId ?? "—"}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-400">
                    Token Expires
                  </div>
                  <div className="mt-1 text-sm text-slate-800">
                    {formatUnixTime(claims.exp)}
                  </div>
                </div>
              </div>
            </div>

            {/* Raw /me response */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Raw decoded payload from <code className="text-emerald-700">GET /me</code>
                </h2>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-xs leading-relaxed text-emerald-300">
                {JSON.stringify(claims, null, 2)}
              </pre>
            </div>

            {/* Access token box */}
            {token && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <KeyRound className="h-4 w-4 text-slate-400" />
                    Access Token (JWT)
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyToken()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <div className="break-all rounded-xl bg-slate-100 p-3 font-mono text-xs text-slate-600">
                  {token}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-md">
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20">
                <ShieldCheck className="h-7 w-7" />
              </div>

              <h1 className="text-xl font-semibold text-slate-900">
                Welcome to Client App 1
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Sign in with your SSO account to test the authorization code
                flow and inspect the decoded JWT user data.
              </p>

              {error && (
                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleLogin}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-500 active:bg-emerald-700"
              >
                <LogIn className="h-4 w-4" />
                Sign in with SSO
              </button>

              <p className="mt-5 text-xs text-slate-400">
                Callback URL:{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                  http://localhost:5174/callback
                </code>
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

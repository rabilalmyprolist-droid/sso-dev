import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, AppWindow, Loader2, Moon, ShieldCheck, Sun } from "lucide-react";
import { ApiError, resolveLogoUrl, ssoApi } from "../lib/api";
import { useTheme } from "../lib/theme";
import type { SsoClientInfo } from "../types";

interface SsoAuthLayoutProps {
  clientId: string;
  title: string;
  subtitle: (appName: string) => string;
  children: ReactNode;
  footer?: ReactNode;
}

export function SsoAuthLayout({
  clientId,
  title,
  subtitle,
  children,
  footer,
}: SsoAuthLayoutProps) {
  const { theme, toggleTheme } = useTheme();
  const [client, setClient] = useState<SsoClientInfo | null>(null);
  const [loading, setLoading] = useState(Boolean(clientId));
  const [clientError, setClientError] = useState<string | null>(
    clientId ? null : "Missing clientId parameter. Please start sign-in from your application.",
  );

  useEffect(() => {
    if (!clientId) {
      setClient(null);
      setLoading(false);
      setClientError(
        "Missing clientId parameter. Please start sign-in from your application.",
      );
      return;
    }

    let cancelled = false;
    setLoading(true);
    setClientError(null);

    ssoApi
      .getClient(clientId)
      .then((info) => {
        if (!cancelled) {
          setClient(info);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setClient(null);
          setClientError(
            err instanceof ApiError
              ? err.message
              : "Unable to load client application details.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 py-12 dark:bg-slate-950">
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute right-5 top-5 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        aria-label="Toggle color theme"
      >
        {theme === "dark" ? (
          <Sun className="h-4 w-4" />
        ) : (
          <Moon className="h-4 w-4" />
        )}
      </button>

      <div className="w-full max-w-md">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600 dark:text-indigo-400" />
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                Verifying application...
              </p>
            </div>
          ) : clientError || !client ? (
            <div className="flex flex-col items-center py-6 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Invalid SSO Request
              </h1>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {clientError || "Client application not found."}
              </p>
            </div>
          ) : (
            <>
              <div className="mb-6 flex flex-col items-center text-center">
                {client.logo ? (
                  <div className="mb-4 flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-700 dark:bg-white">
                    <img
                      src={resolveLogoUrl(client.logo) ?? undefined}
                      alt={`${client.name} logo`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/25">
                    <AppWindow className="h-7 w-7" />
                  </div>
                )}
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
                  <span>{client.name}</span>
                </div>
                <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {title}
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {subtitle(client.name)}
                </p>
              </div>

              {children}

              {footer && (
                <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  {footer}
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Secured by Single Sign-On</span>
        </div>
      </div>
    </div>
  );
}

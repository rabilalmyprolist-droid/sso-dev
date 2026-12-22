import { useEffect, useState } from "react";
import {
  AppWindow,
  ArrowRight,
  Plus,
  ShieldCheck,
  Users,
  Webhook,
} from "lucide-react";
import { ApiError, appsApi, resolveLogoUrl, rolesApi, usersApi } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { AppRegister, PageRoute } from "../types";
import {
  Button,
  CopyButton,
  ErrorBanner,
  PageLoader,
  RoleBadge,
  formatDate,
} from "../components/ui";

export function OverviewPage({
  onNavigate,
}: {
  onNavigate: (route: PageRoute) => void;
}) {
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [apps, setApps] = useState<AppRegister[]>([]);
  const [userCount, setUserCount] = useState<number | null>(null);
  const [roleCount, setRoleCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const load = async () => {
      try {
        const [appsData, usersData, rolesData] = await Promise.all([
          appsApi.list(100, 0),
          isAdmin ? usersApi.list(100, 0) : Promise.resolve(null),
          isSuperAdmin ? rolesApi.list(100, 0) : Promise.resolve(null),
        ]);
        if (!active) return;
        setApps(appsData);
        setUserCount(usersData ? usersData.length : null);
        setRoleCount(rolesData ? rolesData.length : null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Failed to load dashboard summary.",
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [isAdmin, isSuperAdmin]);

  if (loading) return <PageLoader />;

  const webhookCount = apps.filter((a) => Boolean(a.webHookUrl)).length;
  const recentApps = [...apps].slice(-5).reverse();

  const stats = [
    {
      label: "Registered Apps",
      value: apps.length,
      icon: AppWindow,
      color:
        "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400",
      onClick: () => onNavigate("apps"),
    },
    {
      label: "Webhooks Enabled",
      value: webhookCount,
      icon: Webhook,
      color:
        "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400",
      onClick: () => onNavigate("apps"),
    },
    ...(isAdmin
      ? [
          {
            label: "Total Users",
            value: userCount ?? 0,
            icon: Users,
            color:
              "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400",
            onClick: () => onNavigate("users"),
          },
        ]
      : []),
    ...(isSuperAdmin
      ? [
          {
            label: "Role Assignments",
            value: roleCount ?? 0,
            icon: ShieldCheck,
            color:
              "bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400",
            onClick: () => onNavigate("roles"),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* Welcome banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Welcome back, {user?.name ?? "User"}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? "You have full superadmin access to applications, users, and role assignments."
              : isAdmin
                ? "You can manage user accounts and register or maintain SSO applications."
                : "Register and manage your Single Sign-On client applications."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => onNavigate("apps")}>
            <Plus className="h-4 w-4" />
            Register app
          </Button>
          {isAdmin && (
            <Button variant="secondary" onClick={() => onNavigate("users")}>
              Manage users
            </Button>
          )}
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <button
              key={stat.label}
              type="button"
              onClick={stat.onClick}
              className="group flex items-start justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all hover:border-indigo-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/40"
            >
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {stat.label}
                </p>
                <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {stat.value}
                </p>
              </div>
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${stat.color}`}
              >
                <Icon className="h-5 w-5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Two-column lower section */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recent apps */}
        <div className="rounded-2xl border border-slate-200 bg-white lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Applications
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("apps")}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentApps.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No SSO applications registered yet.
              </p>
              <Button
                size="sm"
                className="mt-4"
                onClick={() => onNavigate("apps")}
              >
                <Plus className="h-3.5 w-3.5" />
                Register your first app
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentApps.map((app) => (
                <div
                  key={app.id}
                  className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
                      {app.logo ? (
                        <img
                          src={resolveLogoUrl(app.logo) ?? undefined}
                          alt={`${app.name} logo`}
                          className="h-full w-full object-contain p-0.5"
                        />
                      ) : (
                        <AppWindow className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {app.name}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {app.redirectUrl}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <CopyButton value={app.appId} label="App ID" />
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {formatDate(app.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Access permissions card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Your Access Level
          </h3>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {user?.roles.map((role) => (
              <RoleBadge key={role} role={role} />
            ))}
          </div>

          <ul className="mt-5 space-y-3 text-sm">
            {[
              { label: "Register & manage SSO apps", allowed: true },
              { label: "Rotate app secrets & webhooks", allowed: true },
              { label: "Create & manage users", allowed: isAdmin },
              { label: "Assign & revoke user roles", allowed: isSuperAdmin },
            ].map((perm) => (
              <li
                key={perm.label}
                className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    perm.allowed
                      ? "bg-emerald-500"
                      : "bg-slate-300 dark:bg-slate-700"
                  }`}
                />
                <span
                  className={
                    perm.allowed
                      ? ""
                      : "text-slate-400 line-through dark:text-slate-500"
                  }
                >
                  {perm.label}
                </span>
              </li>
            ))}
          </ul>

          {isSuperAdmin && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-6 w-full"
              onClick={() => onNavigate("roles")}
            >
              Open role management
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

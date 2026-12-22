import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "./lib/auth";
import { ThemeProvider } from "./lib/theme";
import type { PageRoute } from "./types";
import { Layout } from "./components/Layout";
import { AuthPage } from "./pages/AuthPage";
import { SsoLoginPage } from "./pages/SsoLoginPage";
import { SsoSignUpPage } from "./pages/SsoSignUpPage";
import { OverviewPage } from "./pages/OverviewPage";
import { AppsPage } from "./pages/AppsPage";
import { UsersPage } from "./pages/UsersPage";
import { RolesPage } from "./pages/RolesPage";

const VALID_ROUTES: PageRoute[] = ["overview", "apps", "users", "roles"];

interface ParsedHashRoute {
  ssoMode: "login" | "signup" | null;
  clientId: string;
  state?: string;
  dashboardRoute: PageRoute;
}

const parseLocation = (): ParsedHashRoute => {
  const rawHash = window.location.hash.replace(/^#\/?/, "");
  const [rawPath, rawHashQuery = ""] = rawHash.split("?");
  const hashParams = new URLSearchParams(rawHashQuery);
  const searchParams = new URLSearchParams(window.location.search);

  const clientId =
    hashParams.get("clientId") ?? searchParams.get("clientId") ?? "";
  const state =
    hashParams.get("state") ?? searchParams.get("state") ?? undefined;

  if (rawPath === "sso/login") {
    return { ssoMode: "login", clientId, state, dashboardRoute: "overview" };
  }
  if (rawPath === "sso/signup") {
    return { ssoMode: "signup", clientId, state, dashboardRoute: "overview" };
  }
  if (!rawPath && searchParams.has("clientId")) {
    return { ssoMode: "login", clientId, state, dashboardRoute: "overview" };
  }

  return {
    ssoMode: null,
    clientId: "",
    dashboardRoute: VALID_ROUTES.includes(rawPath as PageRoute)
      ? (rawPath as PageRoute)
      : "overview",
  };
};

const buildSsoHash = (
  mode: "login" | "signup",
  clientId: string,
  state?: string,
): string => {
  const params = new URLSearchParams();
  if (clientId) params.set("clientId", clientId);
  if (state) params.set("state", state);
  const query = params.toString();
  return `#/sso/${mode}${query ? `?${query}` : ""}`;
};

function Dashboard() {
  const { isAuthenticated, isLoading, isAdmin, isSuperAdmin } = useAuth();
  const [location, setLocation] = useState<ParsedHashRoute>(parseLocation);

  useEffect(() => {
    const onHashChange = () => setLocation(parseLocation());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = (next: PageRoute) => {
    window.location.hash = `#/${next}`;
    setLocation({
      ssoMode: null,
      clientId: "",
      dashboardRoute: next,
    });
  };

  const switchSsoMode = (mode: "login" | "signup") => {
    window.location.hash = buildSsoHash(
      mode,
      location.clientId,
      location.state,
    );
  };

  if (location.ssoMode === "login") {
    return (
      <SsoLoginPage
        clientId={location.clientId}
        state={location.state}
        onSwitchToSignUp={() => switchSsoMode("signup")}
      />
    );
  }

  if (location.ssoMode === "signup") {
    return (
      <SsoSignUpPage
        clientId={location.clientId}
        state={location.state}
        onSwitchToLogin={() => switchSsoMode("login")}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600 dark:text-indigo-400" />
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
          Checking session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthPage />;
  }

  // Guard routes against unauthorized role access
  const resolvedRoute: PageRoute =
    location.dashboardRoute === "roles" && !isSuperAdmin
      ? "overview"
      : location.dashboardRoute === "users" && !isAdmin
        ? "overview"
        : location.dashboardRoute;

  return (
    <Layout activeRoute={resolvedRoute} onNavigate={navigate}>
      {resolvedRoute === "overview" && <OverviewPage onNavigate={navigate} />}
      {resolvedRoute === "apps" && <AppsPage />}
      {resolvedRoute === "users" && <UsersPage />}
      {resolvedRoute === "roles" && <RolesPage />}
    </Layout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Dashboard />
      </AuthProvider>
    </ThemeProvider>
  );
}

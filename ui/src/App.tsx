import { useEffect, useState } from "react";
import { AuthProvider, useAuth } from "./lib/auth";
import { ThemeProvider } from "./lib/theme";
import type { PageRoute } from "./types";
import { Layout } from "./components/Layout";
import { AuthPage } from "./pages/AuthPage";
import { OverviewPage } from "./pages/OverviewPage";
import { AppsPage } from "./pages/AppsPage";
import { UsersPage } from "./pages/UsersPage";
import { RolesPage } from "./pages/RolesPage";

const VALID_ROUTES: PageRoute[] = ["overview", "apps", "users", "roles"];

const readRouteFromHash = (): PageRoute => {
  const hash = window.location.hash.replace(/^#\/?/, "");
  return VALID_ROUTES.includes(hash as PageRoute)
    ? (hash as PageRoute)
    : "overview";
};

function Dashboard() {
  const { isAuthenticated, isAdmin, isSuperAdmin } = useAuth();
  const [route, setRoute] = useState<PageRoute>(readRouteFromHash);

  useEffect(() => {
    const onHashChange = () => setRoute(readRouteFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = (next: PageRoute) => {
    setRoute(next);
    window.location.hash = `#/${next}`;
  };

  if (!isAuthenticated) {
    return <AuthPage />;
  }

  // Guard routes against unauthorized role access
  const resolvedRoute: PageRoute =
    route === "roles" && !isSuperAdmin
      ? "overview"
      : route === "users" && !isAdmin
        ? "overview"
        : route;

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

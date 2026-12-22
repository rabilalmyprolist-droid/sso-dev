import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  AppWindow,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Webhook,
  X,
} from "lucide-react";

const ALLOWED_LOGO_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_LOGO_BYTES = 512 * 1024;
import { ApiError, appsApi, resolveLogoUrl } from "../lib/api";
import type { AppRegister, AppRegisterWithSecret } from "../types";
import {
  Button,
  ConfirmModal,
  CopyButton,
  EmptyState,
  ErrorBanner,
  Input,
  Modal,
  PageLoader,
  Toast,
  formatDate,
} from "../components/ui";

export function AppsPage() {
  const [apps, setApps] = useState<AppRegister[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  // Create/Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<AppRegister | null>(null);
  const [name, setName] = useState("");
  const [redirectUrl, setRedirectUrl] = useState("");
  const [webHookUrl, setWebHookUrl] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // One-time secret reveal modal
  const [secretApp, setSecretApp] = useState<AppRegisterWithSecret | null>(null);
  const [secretReason, setSecretReason] = useState<"created" | "rotated">(
    "created",
  );

  // Rotate & delete confirmation modals
  const [rotateTarget, setRotateTarget] = useState<AppRegister | null>(null);
  const [rotating, setRotating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AppRegister | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadApps = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await appsApi.list(100, 0);
      setApps(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to load registered applications.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApps();
  }, [loadApps]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (app) =>
        app.name.toLowerCase().includes(q) ||
        app.appId.toLowerCase().includes(q) ||
        app.redirectUrl.toLowerCase().includes(q) ||
        (app.webHookUrl ?? "").toLowerCase().includes(q),
    );
  }, [apps, query]);

  const openCreate = () => {
    setEditingApp(null);
    setName("");
    setRedirectUrl("");
    setWebHookUrl("");
    setLogo(null);
    if (logoInputRef.current) logoInputRef.current.value = "";
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (app: AppRegister) => {
    setEditingApp(app);
    setName(app.name);
    setRedirectUrl(app.redirectUrl);
    setWebHookUrl(app.webHookUrl ?? "");
    setLogo(app.logo ?? null);
    if (logoInputRef.current) logoInputRef.current.value = "";
    setFormError(null);
    setFormOpen(true);
  };

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      setFormError("App logo must be a PNG, JPEG, WebP, or GIF image.");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      setFormError("App logo must be 512 KB or smaller.");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogo(reader.result);
        setFormError(null);
      }
    };
    reader.onerror = () => {
      setFormError("Failed to read logo file. Please try again.");
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setLogo(null);
    if (logoInputRef.current) logoInputRef.current.value = "";
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    const trimmedName = name.trim();
    const trimmedRedirect = redirectUrl.trim();
    const trimmedWebhook = webHookUrl.trim();

    try {
      if (editingApp) {
        const payload: {
          name?: string;
          redirectUrl?: string;
          webHookUrl?: string | null;
          logo?: string | null;
        } = {};

        if (trimmedName !== editingApp.name) payload.name = trimmedName;
        if (trimmedRedirect !== editingApp.redirectUrl) {
          payload.redirectUrl = trimmedRedirect;
        }
        const nextWebhook = trimmedWebhook === "" ? null : trimmedWebhook;
        if (nextWebhook !== editingApp.webHookUrl) {
          payload.webHookUrl = nextWebhook;
        }
        if (logo !== (editingApp.logo ?? null)) {
          payload.logo = logo;
        }

        if (Object.keys(payload).length === 0) {
          setFormOpen(false);
          return;
        }

        const updated = await appsApi.update(editingApp.id, payload);
        setApps((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
        setFormOpen(false);
        setToast({ message: "Application updated", type: "success" });
      } else {
        const created = await appsApi.create({
          name: trimmedName,
          redirectUrl: trimmedRedirect,
          webHookUrl: trimmedWebhook === "" ? null : trimmedWebhook,
          logo,
        });
        const { appSecret: _, ...publicApp } = created;
        setApps((prev) => [...prev, publicApp]);
        setFormOpen(false);
        setSecretReason("created");
        setSecretApp(created);
      }
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to save application.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRotate = async () => {
    if (!rotateTarget) return;
    setRotating(true);
    try {
      const updated = await appsApi.rotateSecret(rotateTarget.id);
      setRotateTarget(null);
      setSecretReason("rotated");
      setSecretApp(updated);
    } catch (err) {
      setRotateTarget(null);
      setToast({
        message:
          err instanceof ApiError ? err.message : "Failed to rotate secret.",
        type: "error",
      });
    } finally {
      setRotating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await appsApi.remove(deleteTarget.id);
      setApps((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      setToast({ message: "Application deleted", type: "success" });
    } catch (err) {
      setDeleteTarget(null);
      setToast({
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to delete application.",
        type: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apps by name, ID, or URL..."
            className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Register app
        </Button>
      </div>

      {loading ? (
        <PageLoader />
      ) : filteredApps.length === 0 ? (
        <EmptyState
          icon={<AppWindow className="h-6 w-6" />}
          title={
            query.trim() ? "No matching applications" : "No applications yet"
          }
          description={
            query.trim()
              ? "Try a different search term to find a registered SSO app."
              : "Register your first client application to get an App ID and secret for Single Sign-On."
          }
          action={
            !query.trim() && (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Register app
              </Button>
            )
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Application</th>
                  <th className="px-5 py-3.5">App ID</th>
                  <th className="px-5 py-3.5">Redirect URL</th>
                  <th className="px-5 py-3.5">Webhook URL</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredApps.map((app) => (
                  <tr
                    key={app.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-4 font-medium text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-3">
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
                        <span className="truncate">{app.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1.5">
                        <code className="max-w-44 truncate rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {app.appId}
                        </code>
                        <CopyButton value={app.appId} label="Copy" />
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className="block max-w-56 truncate text-slate-600 dark:text-slate-300"
                        title={app.redirectUrl}
                      >
                        {app.redirectUrl}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      {app.webHookUrl ? (
                        <span
                          className="inline-flex max-w-52 items-center gap-1.5 truncate text-emerald-700 dark:text-emerald-400"
                          title={app.webHookUrl}
                        >
                          <Webhook className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{app.webHookUrl}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          Not configured
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(app.createdAt)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setRotateTarget(app)}
                          title="Rotate app secret"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span className="hidden xl:inline">Rotate</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(app)}
                          title="Edit application"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(app)}
                          title="Delete application"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingApp ? "Edit application" : "Register SSO application"}
        description={
          editingApp
            ? "Update the app name, redirect URL, or webhook endpoint."
            : "A unique App ID and one-time secret will be generated automatically."
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <ErrorBanner
              message={formError}
              onDismiss={() => setFormError(null)}
            />
          )}

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
              App logo (optional)
            </label>
            <div className="flex items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-700 dark:bg-white">
                {logo ? (
                  <img
                    src={resolveLogoUrl(logo) ?? undefined}
                    alt="App logo preview"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <AppWindow className="h-6 w-6 text-slate-400" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleLogoChange}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {logo ? "Change logo" : "Upload logo"}
                  </Button>
                  {logo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRemoveLogo}
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    >
                      <X className="h-3.5 w-3.5" />
                      Remove
                    </Button>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  PNG, JPG, WebP, or GIF up to 512 KB. Shown on the SSO sign-in
                  and sign-up screens.
                </p>
              </div>
            </div>
          </div>

          <Input
            label="Application name"
            name="name"
            required
            minLength={2}
            maxLength={255}
            placeholder="e.g. Marketing Portal"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <Input
            label="Redirect URL"
            name="redirectUrl"
            type="url"
            required
            maxLength={2048}
            placeholder="https://app.example.com/auth/callback"
            hint="Where users are redirected after signing in."
            value={redirectUrl}
            onChange={(e) => setRedirectUrl(e.target.value)}
          />

          <Input
            label="Webhook URL (optional)"
            name="webHookUrl"
            type="url"
            maxLength={2048}
            placeholder="https://app.example.com/webhooks/sso"
            hint="Leave blank to disable or remove webhook notifications."
            value={webHookUrl}
            onChange={(e) => setWebHookUrl(e.target.value)}
          />

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setFormOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingApp ? "Save changes" : "Register app"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* One-time secret modal */}
      <Modal
        open={Boolean(secretApp)}
        onClose={() => setSecretApp(null)}
        title={
          secretReason === "created"
            ? "Application registered"
            : "App secret rotated"
        }
        description={secretApp?.name}
      >
        {secretApp && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Copy and store this <strong>App Secret</strong> now. For
                security reasons, it will not be shown again.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                App ID
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <code className="truncate font-mono text-xs text-slate-900 dark:text-slate-100">
                  {secretApp.appId}
                </code>
                <CopyButton value={secretApp.appId} />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                App Secret
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <code className="break-all font-mono text-xs text-slate-900 dark:text-slate-100">
                  {secretApp.appSecret}
                </code>
                <CopyButton value={secretApp.appSecret} />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button onClick={() => setSecretApp(null)}>
                I&apos;ve saved this secret
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Rotate confirm modal */}
      <ConfirmModal
        open={Boolean(rotateTarget)}
        onClose={() => setRotateTarget(null)}
        onConfirm={handleRotate}
        title="Rotate app secret"
        message={`Rotating the secret for "${rotateTarget?.name}" will immediately invalidate the previous secret. Any client using it will need to be updated.`}
        confirmLabel="Rotate secret"
        loading={rotating}
      />

      {/* Delete confirm modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete application"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? This action cannot be undone.`}
        confirmLabel="Delete app"
        loading={deleting}
      />

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

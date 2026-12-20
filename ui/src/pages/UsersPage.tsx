import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { ApiError, usersApi } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { PublicUser } from "../types";
import {
  Avatar,
  Button,
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  Input,
  Modal,
  PageLoader,
  Toast,
  formatDate,
} from "../components/ui";

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PublicUser | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profilePicture, setProfilePicture] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<PublicUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadUsers = useCallback(async (searchTerm: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = searchTerm
        ? await usersApi.search(searchTerm, 100, 0)
        : await usersApi.list(100, 0);
      setUsers(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load users.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers(debouncedQuery);
  }, [debouncedQuery, loadUsers]);

  const openCreate = () => {
    setEditingUser(null);
    setName("");
    setEmail("");
    setPassword("");
    setProfilePicture("");
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (user: PublicUser) => {
    setEditingUser(user);
    setName(user.name);
    setEmail(user.email);
    setPassword("");
    setProfilePicture(user.profilePicture ?? "");
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPic = profilePicture.trim();

    try {
      if (editingUser) {
        const payload: {
          name?: string;
          email?: string;
          profilePicture?: string | null;
          password?: string;
        } = {};
        if (trimmedName !== editingUser.name) payload.name = trimmedName;
        if (trimmedEmail !== editingUser.email) payload.email = trimmedEmail;
        const nextPic = trimmedPic === "" ? null : trimmedPic;
        if (nextPic !== editingUser.profilePicture) {
          payload.profilePicture = nextPic;
        }
        if (password) payload.password = password;

        if (Object.keys(payload).length === 0) {
          setFormOpen(false);
          return;
        }

        const updated = await usersApi.update(editingUser.id, payload);
        setUsers((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
        setFormOpen(false);
        setToast({ message: "User updated", type: "success" });
      } else {
        const created = await usersApi.create({
          name: trimmedName,
          email: trimmedEmail,
          password,
          profilePicture: trimmedPic === "" ? null : trimmedPic,
        });
        setUsers((prev) => [...prev, created]);
        setFormOpen(false);
        setToast({ message: "User created", type: "success" });
      }
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to save user.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await usersApi.remove(deleteTarget.id);
      setUsers((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      setToast({ message: "User deleted", type: "success" });
    } catch (err) {
      setDeleteTarget(null);
      setToast({
        message:
          err instanceof ApiError ? err.message : "Failed to delete user.",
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
            placeholder="Search users by name or email..."
            className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add user
        </Button>
      </div>

      {loading ? (
        <PageLoader />
      ) : users.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={debouncedQuery ? "No matching users" : "No users found"}
          description={
            debouncedQuery
              ? "Try a different name or email search."
              : "Create user accounts to give people access to the SSO console."
          }
          action={
            !debouncedQuery && (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add user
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
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Email</th>
                  <th className="px-5 py-3.5">ID</th>
                  <th className="px-5 py-3.5">Joined</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <tr
                      key={u.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <Avatar name={u.name} src={u.profilePicture} />
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {u.name}
                            </span>
                            {isSelf && (
                              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                                You
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {u.email}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                        #{u.id}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(u.createdAt)}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(u)}
                            title="Edit user"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(u)}
                            title="Delete user"
                            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingUser ? "Edit user" : "Add user"}
        description={
          editingUser
            ? "Update account details. Leave password blank to keep it unchanged."
            : "Create a new user account. Assign roles in Role Management."
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <ErrorBanner
              message={formError}
              onDismiss={() => setFormError(null)}
            />
          )}

          <Input
            label="Full name"
            name="name"
            required
            minLength={3}
            maxLength={255}
            placeholder="Alex Morgan"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <Input
            label="Email address"
            name="email"
            type="email"
            required
            minLength={3}
            maxLength={255}
            placeholder="alex@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <Input
            label={editingUser ? "New password (optional)" : "Password"}
            name="password"
            type="password"
            required={!editingUser}
            minLength={8}
            maxLength={30}
            placeholder={
              editingUser ? "Leave blank to keep current" : "8–30 characters"
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <Input
            label="Profile picture URL (optional)"
            name="profilePicture"
            type="url"
            maxLength={2048}
            placeholder="https://example.com/avatar.png"
            value={profilePicture}
            onChange={(e) => setProfilePicture(e.target.value)}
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
              {editingUser ? "Save changes" : "Create user"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete user"
        message={
          deleteTarget?.id === currentUser?.id
            ? "You are about to delete your own account and all associated role assignments. Continue?"
            : `Are you sure you want to delete "${deleteTarget?.name}" (${deleteTarget?.email})? Associated roles will also be deleted.`
        }
        confirmLabel="Delete user"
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

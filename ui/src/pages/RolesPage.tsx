import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Pencil, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";
import { ApiError, rolesApi, usersApi } from "../lib/api";
import type { PublicUser, RoleRecord, UserRole } from "../types";
import {
  Avatar,
  Button,
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  Modal,
  PageLoader,
  RoleBadge,
  Select,
  Toast,
  formatDate,
} from "../components/ui";

const ROLE_OPTIONS: UserRole[] = ["superadmin", "admin", "user"];

export function RolesPage() {
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | UserRole>("all");
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  // Assign / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleRecord | null>(null);
  const [userId, setUserId] = useState<string>("");
  const [role, setRole] = useState<UserRole>("user");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<RoleRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rolesData, usersData] = await Promise.all([
        rolesApi.list(100, 0),
        usersApi.list(100, 0),
      ]);
      setRoles(rolesData);
      setUsers(usersData);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to load role assignments.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const userMap = useMemo(() => {
    const map = new Map<number, PublicUser>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const filteredRoles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return roles.filter((record) => {
      if (roleFilter !== "all" && record.role !== roleFilter) return false;
      if (!q) return true;
      const u = userMap.get(record.userId);
      return (
        record.role.toLowerCase().includes(q) ||
        String(record.userId).includes(q) ||
        (u?.name.toLowerCase().includes(q) ?? false) ||
        (u?.email.toLowerCase().includes(q) ?? false)
      );
    });
  }, [roles, roleFilter, query, userMap]);

  const openCreate = () => {
    setEditingRole(null);
    setUserId(users[0] ? String(users[0].id) : "");
    setRole("user");
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (record: RoleRecord) => {
    setEditingRole(record);
    setUserId(String(record.userId));
    setRole(record.role);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedUserId = Number(userId);
    if (!Number.isInteger(parsedUserId) || parsedUserId <= 0) {
      setFormError("Please select a valid user.");
      return;
    }

    setSaving(true);
    try {
      if (editingRole) {
        const updated = await rolesApi.update(editingRole.id, {
          userId: parsedUserId,
          role,
        });
        setRoles((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
        setFormOpen(false);
        setToast({ message: "Role updated", type: "success" });
      } else {
        const created = await rolesApi.create({ userId: parsedUserId, role });
        setRoles((prev) => [...prev, created]);
        setFormOpen(false);
        setToast({ message: "Role assigned", type: "success" });
      }
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to save role.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await rolesApi.remove(deleteTarget.id);
      setRoles((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      setToast({ message: "Role removed", type: "success" });
    } catch (err) {
      setDeleteTarget(null);
      setToast({
        message:
          err instanceof ApiError ? err.message : "Failed to remove role.",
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
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by user or role..."
              className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as "all" | UserRole)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            aria-label="Filter by role"
          >
            <option value="all">All roles</option>
            <option value="superadmin">Superadmin</option>
            <option value="admin">Admin</option>
            <option value="user">User</option>
          </select>
        </div>

        <Button onClick={openCreate} disabled={users.length === 0}>
          <Plus className="h-4 w-4" />
          Assign role
        </Button>
      </div>

      {loading ? (
        <PageLoader />
      ) : filteredRoles.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-6 w-6" />}
          title="No role assignments found"
          description={
            query.trim() || roleFilter !== "all"
              ? "Try adjusting your search or role filter."
              : "Assign roles to users to control their access across the SSO platform."
          }
          action={
            !query.trim() &&
            roleFilter === "all" &&
            users.length > 0 && (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Assign role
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
                  <th className="px-5 py-3.5">Role</th>
                  <th className="px-5 py-3.5">Assignment ID</th>
                  <th className="px-5 py-3.5">Assigned</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRoles.map((record) => {
                  const u = userMap.get(record.userId);
                  return (
                    <tr
                      key={record.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={u?.name ?? `User ${record.userId}`}
                            src={u?.profilePicture}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {u?.name ?? `User #${record.userId}`}
                            </div>
                            <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {u?.email ?? "Unknown email"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <RoleBadge role={record.role} />
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                        #{record.id}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(record.createdAt)}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(record)}
                            title="Edit role"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(record)}
                            title="Remove role"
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

      {/* Assign / Edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingRole ? "Edit role assignment" : "Assign role"}
        description="Note: role changes take effect the next time the user signs in and receives a new JWT."
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <ErrorBanner
              message={formError}
              onDismiss={() => setFormError(null)}
            />
          )}

          <Select
            label="User"
            name="userId"
            required
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </Select>

          <Select
            label="Role"
            name="role"
            required
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            hint="superadmin: full access · admin: users & apps · user: SSO apps"
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option.charAt(0).toUpperCase() + option.slice(1)}
              </option>
            ))}
          </Select>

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
              {editingRole ? "Save changes" : "Assign role"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Remove role assignment"
        message={`Remove the "${deleteTarget?.role}" role from ${
          deleteTarget
            ? (userMap.get(deleteTarget.userId)?.name ??
              `User #${deleteTarget.userId}`)
            : ""
        }?`}
        confirmLabel="Remove role"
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

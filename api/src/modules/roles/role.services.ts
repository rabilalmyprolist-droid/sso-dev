import { asc, eq } from "drizzle-orm";
import db from "../../../database/index.js";
import { NewRole, Role, roles } from "../../../database/schema.js";

export type CreateRolePayload = Pick<NewRole, "userId" | "role">;
export type UpdateRolePayload = Partial<CreateRolePayload>;

export const roleServices = {
  create: async (payload: CreateRolePayload): Promise<Role> => {
    const [createdRole] = await db
      .insert(roles)
      .values({
        userId: payload.userId,
        role: payload.role ?? "user",
      })
      .returning();
    return createdRole;
  },

  list: async ({
    limit = 50,
    offset = 0,
  }: { limit?: number; offset?: number } = {}): Promise<Role[]> => {
    return db
      .select()
      .from(roles)
      .orderBy(asc(roles.id))
      .limit(limit)
      .offset(offset);
  },

  getById: async (id: number): Promise<Role | null> => {
    const [role] = await db.select().from(roles).where(eq(roles.id, id));
    return role ?? null;
  },

  update: async (
    id: number,
    payload: UpdateRolePayload,
  ): Promise<Role | null> => {
    const updates: UpdateRolePayload = {};
    if (payload.userId !== undefined) updates.userId = payload.userId;
    if (payload.role !== undefined) updates.role = payload.role;

    const [updatedRole] = await db
      .update(roles)
      .set(updates)
      .where(eq(roles.id, id))
      .returning();
    return updatedRole ?? null;
  },

  remove: async (id: number): Promise<boolean> => {
    const [deletedRole] = await db
      .delete(roles)
      .where(eq(roles.id, id))
      .returning({ id: roles.id });
    return Boolean(deletedRole);
  },
};

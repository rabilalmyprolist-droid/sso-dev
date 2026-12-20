import { asc, eq, or, sql } from "drizzle-orm";
import db from "../../../database/index.js";
import { NewUser, User, users } from "../../../database/schema.js";
import { hashPassword } from "../../shared/password.js";

export type PublicUser = Omit<User, "password">;
export type CreateUserPayload = Pick<
  NewUser,
  "name" | "email" | "profilePicture" | "password"
>;
export type UpdateUserPayload = Partial<CreateUserPayload>;

const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  profilePicture: users.profilePicture,
  createdAt: users.createdAt,
};

const escapeLikePattern = (value: string): string =>
  value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");

export const userServices = {
  create: async (payload: CreateUserPayload): Promise<PublicUser> => {
    const hashedPassword = await hashPassword(payload.password);
    const [createdUser] = await db
      .insert(users)
      .values({
        name: payload.name,
        email: payload.email,
        profilePicture: payload.profilePicture ?? null,
        password: hashedPassword,
      })
      .returning(publicUserColumns);
    return createdUser;
  },

  list: async ({
    limit = 50,
    offset = 0,
  }: { limit?: number; offset?: number } = {}): Promise<PublicUser[]> => {
    return db
      .select(publicUserColumns)
      .from(users)
      .orderBy(asc(users.id))
      .limit(limit)
      .offset(offset);
  },

  getById: async (id: number): Promise<PublicUser | null> => {
    const [user] = await db
      .select(publicUserColumns)
      .from(users)
      .where(eq(users.id, id));
    return user ?? null;
  },

  search: async ({
    q,
    limit = 50,
    offset = 0,
  }: {
    q: string;
    limit?: number;
    offset?: number;
  }): Promise<PublicUser[]> => {
    const trimmed = q.trim();
    if (!trimmed) return [];

    const pattern = `%${escapeLikePattern(trimmed)}%`;
    return db
      .select(publicUserColumns)
      .from(users)
      .where(
        or(
          sql`${users.name} LIKE ${pattern} ESCAPE '\\'`,
          sql`${users.email} LIKE ${pattern} ESCAPE '\\'`,
        ),
      )
      .orderBy(asc(users.id))
      .limit(limit)
      .offset(offset);
  },

  update: async (
    id: number,
    payload: UpdateUserPayload,
  ): Promise<PublicUser | null> => {
    const updates: UpdateUserPayload = {};
    if (payload.name !== undefined) updates.name = payload.name;
    if (payload.email !== undefined) updates.email = payload.email;
    if (payload.profilePicture !== undefined) {
      updates.profilePicture = payload.profilePicture;
    }
    if (payload.password !== undefined) {
      updates.password = await hashPassword(payload.password);
    }

    const [updatedUser] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, id))
      .returning(publicUserColumns);
    return updatedUser ?? null;
  },

  remove: async (id: number): Promise<boolean> => {
    const [deletedUser] = await db
      .delete(users)
      .where(eq(users.id, id))
      .returning({ id: users.id });
    return Boolean(deletedUser);
  },
};

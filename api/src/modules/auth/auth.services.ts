import { eq } from "drizzle-orm";
import db from "../../../database/index.js";
import { NewUser, Role, User, roles, users } from "../../../database/schema.js";
import { hashPassword, verifyPassword } from "../../shared/password.js";

export type PublicAuthUser = Omit<User, "password"> & {
  roles: Role["role"][];
};

export type SignUpPayload = Pick<
  NewUser,
  "name" | "email" | "profilePicture" | "password"
>;

export type LoginPayload = {
  email: string;
  password: string;
};

export type AuthResponse = {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: PublicAuthUser;
};

const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  profilePicture: users.profilePicture,
  createdAt: users.createdAt,
};

export const authServices = {
  signUp: async (payload: SignUpPayload): Promise<PublicAuthUser> => {
    const hashedPassword = await hashPassword(payload.password);

    return db.transaction((tx) => {
      const [user] = tx
        .insert(users)
        .values({
          name: payload.name,
          email: payload.email,
          profilePicture: payload.profilePicture ?? null,
          password: hashedPassword,
        })
        .returning(publicUserColumns)
        .all();

      const [assignedRole] = tx
        .insert(roles)
        .values({
          userId: user.id,
          role: "user",
        })
        .returning({ role: roles.role })
        .all();

      return { ...user, roles: [assignedRole.role] };
    });
  },

  login: async (payload: LoginPayload): Promise<PublicAuthUser | null> => {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, payload.email));

    if (!user) return null;

    const isPasswordValid = await verifyPassword(
      payload.password,
      user.password,
    );
    if (!isPasswordValid) return null;

    const userRoleRows = await db
      .select({ role: roles.role })
      .from(roles)
      .where(eq(roles.userId, user.id));

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      profilePicture: user.profilePicture,
      createdAt: user.createdAt,
      roles: userRoleRows.map((row) => row.role),
    };
  },

  getUserById: async (userId: number): Promise<PublicAuthUser | null> => {
    const [user] = await db
      .select(publicUserColumns)
      .from(users)
      .where(eq(users.id, userId));

    if (!user) return null;

    const userRoleRows = await db
      .select({ role: roles.role })
      .from(roles)
      .where(eq(roles.userId, user.id));

    return {
      ...user,
      roles: userRoleRows.map((row) => row.role),
    };
  },
};

import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import db from "./index.js";
import { roles, users } from "./schema.js";
import { hashPassword } from "../src/shared/password.js";

const DEFAULT_NAME = "Super Admin";
const DEFAULT_DEV_EMAIL = "superadmin@example.com";
const MIN_PASSWORD_LENGTH = 8;

const isProduction = process.env.NODE_ENV === "production";

const getSuperAdminConfig = () => {
  const name = process.env.SUPERADMIN_NAME?.trim() || DEFAULT_NAME;
  const rawEmail = process.env.SUPERADMIN_EMAIL?.trim();

  if (!rawEmail && isProduction) {
    throw new Error(
      "SUPERADMIN_EMAIL environment variable must be set in production",
    );
  }

  const email = (rawEmail || DEFAULT_DEV_EMAIL).toLowerCase();
  if (!email.includes("@") || email.length < 3 || email.length > 255) {
    throw new Error("SUPERADMIN_EMAIL must be a valid email address");
  }

  if (name.length < 3 || name.length > 255) {
    throw new Error("SUPERADMIN_NAME must be between 3 and 255 characters");
  }

  const envPassword = process.env.SUPERADMIN_PASSWORD;
  if (envPassword !== undefined) {
    if (envPassword.length < MIN_PASSWORD_LENGTH) {
      throw new Error(
        `SUPERADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters`,
      );
    }
    return { name, email, password: envPassword, generatedPassword: false };
  }

  if (isProduction) {
    throw new Error(
      "SUPERADMIN_PASSWORD environment variable must be set in production",
    );
  }

  return {
    name,
    email,
    password: randomBytes(12).toString("base64url"),
    generatedPassword: true,
  };
};

async function seedSuperAdmin(): Promise<void> {
  const config = getSuperAdminConfig();

  const [existingUser] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, config.email));

  if (existingUser) {
    const [existingRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(
        and(eq(roles.userId, existingUser.id), eq(roles.role, "superadmin")),
      );

    if (existingRole) {
      console.log(
        `Superadmin already exists (${existingUser.email}); skipping seed.`,
      );
      return;
    }

    db.insert(roles)
      .values({
        userId: existingUser.id,
        role: "superadmin",
      })
      .run();

    console.log(
      `Assigned 'superadmin' role to existing user (${existingUser.email}). Password was unchanged.`,
    );
    return;
  }

  const hashedPassword = await hashPassword(config.password);

  const createdUser = db.transaction((tx) => {
    const [user] = tx
      .insert(users)
      .values({
        name: config.name,
        email: config.email,
        profilePicture: null,
        password: hashedPassword,
      })
      .returning({ id: users.id, name: users.name, email: users.email })
      .all();

    tx.insert(roles)
      .values({
        userId: user.id,
        role: "superadmin",
      })
      .run();

    return user;
  });

  console.log(`Seeded superadmin user: ${createdUser.email} (id: ${createdUser.id})`);
  if (config.generatedPassword) {
    console.log(`Generated password (save it now): ${config.password}`);
    console.log(
      "Tip: Pass SUPERADMIN_PASSWORD to set a specific password when creating the user.",
    );
  }
}

try {
  await seedSuperAdmin();
} catch (error) {
  console.error(
    "Failed to seed superadmin:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}

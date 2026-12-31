import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, eq, gt, lte } from "drizzle-orm";
import db from "../../../database/index.js";
import { authorizationCodes, roles, users } from "../../../database/schema.js";
import { getJwtExpiresInSeconds } from "../../shared/auth.middleware.js";
import { assertSafeHttpUrl } from "../../shared/url.js";
import { appRegisterServices } from "../app-registers/app-register.services.js";
import type { AuthResponse, PublicAuthUser } from "../auth/auth.services.js";

const DEFAULT_CODE_TTL_SECONDS = 300;
const DEFAULT_SSO_UI_URL = "http://localhost:5173";

export interface AuthorizeQuery {
  clientId: string;
  state?: string;
  prompt?: "login";
}

export interface ClientQuery {
  clientId: string;
}

export interface SsoSignUpPayload {
  clientId: string;
  name: string;
  email: string;
  password: string;
  state?: string;
}

export interface SsoLoginPayload {
  clientId: string;
  email: string;
  password: string;
  state?: string;
}

export interface TokenExchangeQuery {
  client: string;
}

export interface TokenExchangePayload {
  token: string;
}

export class SsoError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "SsoError";
    this.statusCode = statusCode;
  }
}

const hashAuthorizationCode = (code: string): string =>
  createHash("sha256").update(code, "utf8").digest("hex");

const getCodeTtlMs = (): number => {
  const raw = process.env.SSO_CODE_TTL_SECONDS;
  if (!raw) return DEFAULT_CODE_TTL_SECONDS * 1000;

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(
      "SSO_CODE_TTL_SECONDS must be a positive integer (in seconds)",
    );
  }
  return parsed * 1000;
};

const pruneExpiredCodes = (now = Date.now()): void => {
  db.delete(authorizationCodes)
    .where(lte(authorizationCodes.expiresAt, now))
    .run();
};

const getSsoUiUrl = (): string =>
  (process.env.SSO_UI_URL || DEFAULT_SSO_UI_URL).replace(/\/$/, "");

const getUserWithRolesById = async (
  userId: number,
): Promise<PublicAuthUser | null> => {
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      profilePicture: users.profilePicture,
      createdAt: users.createdAt,
    })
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
};

export const ssoServices = {
  buildLoginRedirectUrl: (clientId: string, state?: string): string => {
    const params = new URLSearchParams({ clientId });
    if (state !== undefined && state.length > 0) {
      params.set("state", state);
    }
    return `${getSsoUiUrl()}/#/sso/login?${params.toString()}`;
  },

  buildClientRedirectUrl: (
    redirectUrl: string,
    code: string,
    state?: string,
  ): string => {
    const safeRedirectUrl = assertSafeHttpUrl(redirectUrl, "redirectUrl");
    const target = new URL(safeRedirectUrl);
    target.searchParams.set("code", code);
    if (state !== undefined && state.length > 0) {
      target.searchParams.set("state", state);
    }
    return target.toString();
  },

  createAuthorizationCode: (clientId: string, userId: number): string => {
    const now = Date.now();
    pruneExpiredCodes(now);

    const code = randomBytes(32).toString("hex");
    db.insert(authorizationCodes)
      .values({
        codeHash: hashAuthorizationCode(code),
        clientId,
        userId,
        expiresAt: now + getCodeTtlMs(),
      })
      .run();

    return code;
  },

  userExists: async (userId: number): Promise<boolean> => {
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId));
    return Boolean(user);
  },

  exchangeToken: async (
    jwt: FastifyInstance["jwt"],
    client: string,
    token: string,
  ): Promise<AuthResponse> => {
    // 1. Get client app details and secret by client ID
    const app = await appRegisterServices.getByAppIdWithSecret(client);
    if (!app) {
      throw new SsoError(404, "Client application not found");
    }

    // 2. Verify and decode the client JWT with the same appSecret
    let decoded: { code?: unknown };
    try {
      decoded = jwt.verify<{ code?: unknown }>(token, { key: app.appSecret });
    } catch (error) {
      const errCode =
        error && typeof error === "object" && "code" in error
          ? String((error as { code: unknown }).code)
          : "";
      if (errCode === "FAST_JWT_EXPIRED") {
        throw new SsoError(401, "Token has expired");
      }
      if (errCode.startsWith("FAST_JWT_")) {
        throw new SsoError(401, "Invalid token");
      }
      throw error;
    }

    const code = decoded?.code;
    if (typeof code !== "string" || !code) {
      throw new SsoError(401, "Invalid token: missing authorization code");
    }

    // 3. Atomically look up and consume the authorization code from SQLite
    const now = Date.now();
    pruneExpiredCodes(now);
    const codeHash = hashAuthorizationCode(code);
    const [entry] = db
      .delete(authorizationCodes)
      .where(
        and(
          eq(authorizationCodes.codeHash, codeHash),
          eq(authorizationCodes.clientId, app.appId),
          gt(authorizationCodes.expiresAt, now),
        ),
      )
      .returning({ userId: authorizationCodes.userId })
      .all();

    if (!entry) {
      throw new SsoError(401, "Invalid or expired authorization code");
    }

    // 4. Load user details and return signed access token
    const user = await getUserWithRolesById(entry.userId);
    if (!user) {
      throw new SsoError(404, "User not found");
    }

    const expiresIn = getJwtExpiresInSeconds();
    const tokenPayload = {
      sub: String(user.id),
      email: user.email,
      name: user.name,
      roles: user.roles,
      clientId: app.appId,
    };
    const accessToken = jwt.sign(tokenPayload, {
      key: app.appSecret,
      expiresIn,
    });

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn,
      user,
    };
  },
};

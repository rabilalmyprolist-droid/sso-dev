import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import db from "../../../database/index.js";
import { roles, users } from "../../../database/schema.js";
import { LegacyAppSecretError } from "../../shared/app-secret.js";
import { getJwtExpiresInSeconds } from "../../shared/auth.middleware.js";
import {
  ClientJwtError,
  decodeJwtPayloadUnsafe,
  signHs256Jwt,
  verifyHs256Jwt,
} from "../../shared/client-jwt.js";
import { appRegisterServices } from "../app-registers/app-register.services.js";
import type { AuthResponse, PublicAuthUser } from "../auth/auth.services.js";

const DEFAULT_CODE_TTL_SECONDS = 300;
const DEFAULT_SSO_UI_URL = "http://localhost:5173";

export interface AuthorizeQuery {
  clientId: string;
  state?: string;
}

export interface SsoLoginPayload {
  clientId: string;
  email: string;
  password: string;
  state?: string;
}

export interface TokenExchangePayload {
  token: string;
  clientId?: string;
}

interface AuthCodeEntry {
  clientId: string;
  userId: number;
  expiresAt: number;
}

export class SsoError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "SsoError";
    this.statusCode = statusCode;
  }
}

const authorizationCodes = new Map<string, AuthCodeEntry>();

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
  for (const [code, entry] of authorizationCodes) {
    if (entry.expiresAt <= now) {
      authorizationCodes.delete(code);
    }
  }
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
    const target = new URL("/", getSsoUiUrl());
    target.searchParams.set("clientId", clientId);
    if (state !== undefined && state.length > 0) {
      target.searchParams.set("state", state);
    }
    return target.toString();
  },

  buildClientRedirectUrl: (
    redirectUrl: string,
    code: string,
    state?: string,
  ): string => {
    const target = new URL(redirectUrl);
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
    authorizationCodes.set(code, {
      clientId,
      userId,
      expiresAt: now + getCodeTtlMs(),
    });

    return code;
  },

  exchangeToken: async (
    payload: TokenExchangePayload,
  ): Promise<AuthResponse> => {
    pruneExpiredCodes();

    const unsafePayload = decodeJwtPayloadUnsafe(payload.token);
    if (
      !unsafePayload ||
      typeof unsafePayload.code !== "string" ||
      unsafePayload.code.trim().length === 0
    ) {
      throw new SsoError(401, "Invalid token: missing authorization code");
    }

    const code = unsafePayload.code;
    const entry = authorizationCodes.get(code);
    if (!entry) {
      throw new SsoError(401, "Invalid or expired authorization code");
    }

    if (entry.expiresAt <= Date.now()) {
      authorizationCodes.delete(code);
      throw new SsoError(401, "Authorization code has expired");
    }

    if (payload.clientId !== undefined && payload.clientId !== entry.clientId) {
      throw new SsoError(401, "Authorization code does not belong to client");
    }

    let app;
    try {
      app = await appRegisterServices.getByAppIdWithSecret(entry.clientId);
    } catch (error) {
      if (error instanceof LegacyAppSecretError) {
        throw new SsoError(409, error.message);
      }
      throw error;
    }

    if (!app) {
      authorizationCodes.delete(code);
      throw new SsoError(404, "Client application not found");
    }

    let verifiedPayload: Record<string, unknown>;
    try {
      verifiedPayload = verifyHs256Jwt(payload.token, app.appSecret);
    } catch (error) {
      if (error instanceof ClientJwtError) {
        throw new SsoError(401, error.message);
      }
      throw error;
    }

    if (verifiedPayload.code !== code) {
      throw new SsoError(401, "Authorization code mismatch");
    }

    if (
      verifiedPayload.clientId !== undefined &&
      verifiedPayload.clientId !== entry.clientId
    ) {
      throw new SsoError(401, "Token clientId does not match authorization code");
    }

    // Consume code only after cryptographic verification succeeds
    authorizationCodes.delete(code);

    const user = await getUserWithRolesById(entry.userId);
    if (!user) {
      throw new SsoError(404, "User not found");
    }

    const expiresIn = getJwtExpiresInSeconds();
    const accessToken = signHs256Jwt(
      {
        sub: String(user.id),
        email: user.email,
        name: user.name,
        roles: user.roles,
        clientId: app.appId,
      },
      app.appSecret,
      expiresIn,
    );

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn,
      user,
    };
  },
};

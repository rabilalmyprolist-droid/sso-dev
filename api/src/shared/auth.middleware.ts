import { randomBytes } from "node:crypto";
import "@fastify/jwt";
import type { FastifyReply, FastifyRequest } from "fastify";
import { getSessionCookie } from "./cookie.js";

const DEFAULT_EXPIRES_IN_SECONDS = 3600;

export interface AuthJwtPayload {
  sub: string;
  email: string;
  roles: string[];
}

export interface AuthenticatedUser {
  id: number;
  email: string;
  roles: string[];
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: AuthJwtPayload;
    user: AuthenticatedUser;
  }
}

let devSecret: string | null = null;

export const getJwtSecret = (): string => {
  const envSecret = process.env.JWT_SECRET;
  if (envSecret && envSecret.length > 0) {
    return envSecret;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET environment variable must be set in production");
  }

  if (!devSecret) {
    devSecret = randomBytes(32).toString("hex");
    console.warn(
      "JWT_SECRET is not set; using an ephemeral random secret for this process.",
    );
  }

  return devSecret;
};

export const getJwtExpiresInSeconds = (): number => {
  const raw = process.env.JWT_EXPIRES_IN;
  if (!raw) return DEFAULT_EXPIRES_IN_SECONDS;

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error("JWT_EXPIRES_IN must be a positive integer (in seconds)");
  }

  return parsed;
};

export const formatJwtUser = (payload: AuthJwtPayload): AuthenticatedUser => ({
  id: Number(payload.sub),
  email: payload.email,
  roles: payload.roles,
});

const isValidAuthenticatedUser = (user: unknown): user is AuthenticatedUser => {
  if (!user || typeof user !== "object") return false;
  const candidate = user as Partial<AuthenticatedUser>;
  return (
    typeof candidate.id === "number" &&
    Number.isInteger(candidate.id) &&
    candidate.id > 0 &&
    typeof candidate.email === "string" &&
    Array.isArray(candidate.roles) &&
    candidate.roles.every((role): role is string => typeof role === "string")
  );
};

export const requireAuth = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const hasAuthHeader =
    typeof request.headers.authorization === "string" &&
    request.headers.authorization.length > 0;

  if (hasAuthHeader) {
    try {
      await request.jwtVerify();
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code: unknown }).code)
          : "";

      if (
        code === "FST_JWT_NO_AUTHORIZATION_IN_HEADER" ||
        code === "FST_JWT_BAD_REQUEST"
      ) {
        return reply
          .status(401)
          .send({ message: "Missing or invalid Bearer token" });
      }

      if (code === "FST_JWT_AUTHORIZATION_TOKEN_EXPIRED") {
        return reply.status(401).send({ message: "Token has expired" });
      }

      return reply.status(401).send({ message: "Invalid or expired token" });
    }
  } else {
    const cookieToken = getSessionCookie(request);
    if (!cookieToken) {
      return reply
        .status(401)
        .send({ message: "Missing or invalid authentication token" });
    }

    try {
      const payload = request.server.jwt.verify<AuthJwtPayload>(cookieToken);
      request.user = formatJwtUser(payload);
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code: unknown }).code)
          : "";

      if (code === "FAST_JWT_EXPIRED") {
        return reply.status(401).send({ message: "Token has expired" });
      }

      return reply.status(401).send({ message: "Invalid or expired token" });
    }
  }

  if (!isValidAuthenticatedUser(request.user)) {
    return reply.status(401).send({ message: "Invalid token payload" });
  }
};

import { FastifyPluginAsync, FastifyReply } from "fastify";
import {
  type AuthJwtPayload,
  getJwtExpiresInSeconds,
  requireAuth,
} from "../../shared/auth.middleware.js";
import {
  clearSessionCookie,
  getSessionCookie,
  setSessionCookie,
} from "../../shared/cookie.js";
import authSchemas from "./auth.schemas.json" with { type: "json" };
import {
  AuthResponse,
  LoginPayload,
  PublicAuthUser,
  SignUpPayload,
  authServices,
} from "./auth.services.js";

const isUniqueConstraintError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; cause?: unknown };
  if (
    record.code === "SQLITE_CONSTRAINT_UNIQUE" ||
    record.code === "SQLITE_CONSTRAINT"
  ) {
    return true;
  }
  if (record.cause && typeof record.cause === "object") {
    const cause = record.cause as { code?: unknown };
    return (
      cause.code === "SQLITE_CONSTRAINT_UNIQUE" ||
      cause.code === "SQLITE_CONSTRAINT"
    );
  }
  return false;
};

const createAuthResponse = async (
  reply: FastifyReply,
  user: PublicAuthUser,
): Promise<AuthResponse> => {
  const expiresIn = getJwtExpiresInSeconds();
  const accessToken = await reply.jwtSign(
    {
      sub: String(user.id),
      email: user.email,
      roles: user.roles,
    },
    { expiresIn },
  );

  setSessionCookie(reply, accessToken, expiresIn);
  reply.header("Cache-Control", "no-store");

  return {
    accessToken,
    tokenType: "Bearer",
    expiresIn,
    user,
  };
};

export const authRouters: FastifyPluginAsync = async (app) => {
  app.post<{ Body: SignUpPayload }>(
    "/sign-up",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["Auth"],
        summary: "Sign up",
        description:
          "Creates a new user account with the default 'user' role, sets an HttpOnly SSO session cookie, and returns a JWT access token.",
        body: authSchemas.request.signUpBody,
        response: {
          201: authSchemas.responses.auth,
          400: authSchemas.responses.error,
          409: authSchemas.responses.error,
          429: authSchemas.responses.error,
          500: authSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const user = await authServices.signUp(request.body);
        const result = await createAuthResponse(reply, user);
        return reply.status(201).send(result);
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          return reply.status(409).send({ message: "Email already exists" });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.post<{ Body: LoginPayload }>(
    "/login",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["Auth"],
        summary: "Login",
        description:
          "Authenticates a user with email and password, sets an HttpOnly SSO session cookie, and returns a JWT access token.",
        body: authSchemas.request.loginBody,
        response: {
          200: authSchemas.responses.auth,
          400: authSchemas.responses.error,
          401: authSchemas.responses.error,
          429: authSchemas.responses.error,
          500: authSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const user = await authServices.login(request.body);
        if (!user) {
          return reply
            .status(401)
            .send({ message: "Invalid email or password" });
        }
        const result = await createAuthResponse(reply, user);
        return reply.status(200).send(result);
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.get(
    "/me",
    {
      onRequest: [requireAuth],
      schema: {
        tags: ["Auth"],
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        summary: "Get current session user",
        description:
          "Returns the authenticated user and remaining session lifetime using either the Bearer token or the HttpOnly SSO session cookie.",
        response: {
          200: authSchemas.responses.me,
          401: authSchemas.responses.error,
          500: authSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        reply.header("Cache-Control", "no-store");

        const authHeader = request.headers.authorization;
        const usedCookie = !(
          typeof authHeader === "string" && authHeader.length > 0
        );

        const user = await authServices.getUserById(request.user.id);
        if (!user) {
          if (usedCookie) {
            clearSessionCookie(reply);
          }
          return reply.status(401).send({ message: "Invalid session" });
        }

        const token = usedCookie
          ? getSessionCookie(request)
          : authHeader.replace(/^Bearer\s+/i, "").trim();

        let expiresIn = getJwtExpiresInSeconds();
        if (token) {
          const decoded = app.jwt.decode<AuthJwtPayload & { exp?: number }>(
            token,
          );
          if (decoded && typeof decoded.exp === "number") {
            const remaining = decoded.exp - Math.floor(Date.now() / 1000);
            if (remaining <= 0) {
              if (usedCookie) {
                clearSessionCookie(reply);
              }
              return reply.status(401).send({ message: "Token has expired" });
            }
            expiresIn = remaining;
          }
        }

        return reply.status(200).send({ expiresIn, user });
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.post(
    "/logout",
    {
      schema: {
        tags: ["Auth"],
        summary: "Logout",
        description: "Clears the HttpOnly SSO session cookie.",
        response: {
          200: authSchemas.responses.message,
        },
      },
    },
    async (_request, reply) => {
      clearSessionCookie(reply);
      reply.header("Cache-Control", "no-store");
      return reply.status(200).send({ message: "Logged out" });
    },
  );
};

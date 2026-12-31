import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { LegacyAppSecretError } from "../../shared/app-secret.js";
import { InvalidUrlError } from "../../shared/url.js";
import {
  type AuthJwtPayload,
  getJwtExpiresInSeconds,
} from "../../shared/auth.middleware.js";
import {
  clearSessionCookie,
  getSessionCookie,
  setSessionCookie,
} from "../../shared/cookie.js";
import { appRegisterServices } from "../app-registers/app-register.services.js";
import { type PublicAuthUser, authServices } from "../auth/auth.services.js";
import ssoSchemas from "./sso.schemas.json" with { type: "json" };
import {
  type AuthorizeQuery,
  type ClientQuery,
  SsoError,
  type SsoLoginPayload,
  type SsoSignUpPayload,
  type TokenExchangePayload,
  type TokenExchangeQuery,
  ssoServices,
} from "./sso.services.js";

const issueSsoSessionCookie = async (
  reply: FastifyReply,
  user: PublicAuthUser,
): Promise<void> => {
  const expiresIn = getJwtExpiresInSeconds();
  const sessionToken = await reply.jwtSign(
    {
      sub: String(user.id),
      email: user.email,
      roles: user.roles,
    },
    { expiresIn },
  );
  setSessionCookie(reply, sessionToken, expiresIn);
  reply.header("Cache-Control", "no-store");
};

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

export const ssoRouters: FastifyPluginAsync = async (app) => {
  // Allow standard HTML form POSTs on /sso/login in addition to JSON
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => {
      try {
        const params = new URLSearchParams(body as string);
        const parsed: Record<string, string> = {};
        for (const [key, value] of params.entries()) {
          parsed[key] = value;
        }
        done(null, parsed);
      } catch (error) {
        done(error as Error, undefined);
      }
    },
  );

  // 1. Entry point from client app: validate clientId, reuse SSO session cookie if valid, else redirect to SSO login UI
  app.get<{ Querystring: AuthorizeQuery }>(
    "/authorize",
    {
      schema: {
        tags: ["SSO"],
        summary: "Initiate SSO login",
        description:
          "Validates the client ID. If a valid HttpOnly SSO session cookie is present (and prompt is not 'login'), immediately issues a single-use authorization code and redirects back to the client redirectUrl. Otherwise redirects the user to the SSO login screen.",
        querystring: ssoSchemas.request.authorizeQuery,
        response: {
          302: {
            description:
              "Redirect to client callback URL with code (existing SSO session) or to SSO login screen",
            type: "null",
          },
          400: ssoSchemas.responses.error,
          404: ssoSchemas.responses.error,
          500: ssoSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        reply.header("Cache-Control", "no-store");

        const { clientId, state, prompt } = request.query;
        const clientApp = await appRegisterServices.getByAppId(clientId);
        if (!clientApp) {
          return reply
            .status(404)
            .send({ message: "Client application not found" });
        }

        if (prompt !== "login") {
          const sessionToken = getSessionCookie(request);
          if (sessionToken) {
            let sessionUserId: number | null = null;
            try {
              const payload = app.jwt.verify<AuthJwtPayload>(sessionToken);
              const parsedId = Number(payload.sub);
              if (Number.isInteger(parsedId) && parsedId > 0) {
                sessionUserId = parsedId;
              }
            } catch {
              sessionUserId = null;
            }

            if (
              sessionUserId !== null &&
              (await ssoServices.userExists(sessionUserId))
            ) {
              const code = ssoServices.createAuthorizationCode(
                clientApp.appId,
                sessionUserId,
              );
              const redirectTarget = ssoServices.buildClientRedirectUrl(
                clientApp.redirectUrl,
                code,
                state,
              );
              return reply.redirect(redirectTarget);
            }

            clearSessionCookie(reply);
          }
        }

        const loginUrl = ssoServices.buildLoginRedirectUrl(
          clientApp.appId,
          state,
        );
        return reply.redirect(loginUrl);
      } catch (error) {
        if (error instanceof InvalidUrlError) {
          return reply.status(400).send({ message: error.message });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  // Public client metadata for the SSO login / sign-up UI
  app.get<{ Querystring: ClientQuery }>(
    "/client",
    {
      schema: {
        tags: ["SSO"],
        summary: "Get public client app info",
        description:
          "Returns the client application name and appId for display on the SSO login and sign-up pages.",
        querystring: ssoSchemas.request.clientQuery,
        response: {
          200: ssoSchemas.responses.client,
          400: ssoSchemas.responses.error,
          404: ssoSchemas.responses.error,
          500: ssoSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const clientApp = await appRegisterServices.getByAppId(
          request.query.clientId,
        );
        if (!clientApp) {
          return reply
            .status(404)
            .send({ message: "Client application not found" });
        }

        return reply.status(200).send({
          appId: clientApp.appId,
          name: clientApp.name,
          logo: clientApp.logo ?? null,
        });
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  // 2. Credential verification: set SSO session cookie, issue single-use code, and redirect to client redirectUrl
  app.post<{ Body: SsoLoginPayload }>(
    "/login",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["SSO"],
        summary: "Authenticate user and redirect with authorization code",
        description:
          "Validates user credentials against the database, sets an HttpOnly SSO session cookie, stores a short-lived authorization code hash mapped to clientId and userId in SQLite, and redirects the user to the client app's redirectUrl with the code. Returns JSON { redirectUrl } when Accept: application/json is sent.",
        body: ssoSchemas.request.loginBody,
        response: {
          200: ssoSchemas.responses.redirect,
          302: {
            description: "Redirect to client application callback URL with code",
            type: "null",
          },
          400: ssoSchemas.responses.error,
          401: ssoSchemas.responses.error,
          404: ssoSchemas.responses.error,
          429: ssoSchemas.responses.error,
          500: ssoSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const { clientId, email, password, state } = request.body;
        const clientApp = await appRegisterServices.getByAppId(clientId);
        if (!clientApp) {
          return reply
            .status(404)
            .send({ message: "Client application not found" });
        }

        const user = await authServices.login({ email, password });
        if (!user) {
          return reply
            .status(401)
            .send({ message: "Invalid email or password" });
        }

        await issueSsoSessionCookie(reply, user);

        const code = ssoServices.createAuthorizationCode(
          clientApp.appId,
          user.id,
        );
        const redirectTarget = ssoServices.buildClientRedirectUrl(
          clientApp.redirectUrl,
          code,
          state,
        );
        if (request.headers.accept === "application/json") {
          return reply.status(200).send({ redirectUrl: redirectTarget });
        }
        return reply.redirect(redirectTarget);
      } catch (error) {
        if (error instanceof InvalidUrlError) {
          return reply.status(400).send({ message: error.message });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  // 2b. Account creation via SSO: create user, set SSO session cookie, issue single-use code, and redirect to client redirectUrl
  app.post<{ Body: SsoSignUpPayload }>(
    "/sign-up",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["SSO"],
        summary: "Register user via SSO and redirect with authorization code",
        description:
          "Creates a new user account with the default 'user' role, sets an HttpOnly SSO session cookie, stores a short-lived authorization code hash mapped to clientId and userId in SQLite, and redirects the user to the client app's redirectUrl with the code. Returns JSON { redirectUrl } when Accept: application/json is sent.",
        body: ssoSchemas.request.signUpBody,
        response: {
          200: ssoSchemas.responses.redirect,
          302: {
            description: "Redirect to client application callback URL with code",
            type: "null",
          },
          400: ssoSchemas.responses.error,
          404: ssoSchemas.responses.error,
          409: ssoSchemas.responses.error,
          429: ssoSchemas.responses.error,
          500: ssoSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const { clientId, name, email, password, state } = request.body;
        const clientApp = await appRegisterServices.getByAppId(clientId);
        if (!clientApp) {
          return reply
            .status(404)
            .send({ message: "Client application not found" });
        }

        const user = await authServices.signUp({ name, email, password });

        await issueSsoSessionCookie(reply, user);

        const code = ssoServices.createAuthorizationCode(
          clientApp.appId,
          user.id,
        );
        const redirectTarget = ssoServices.buildClientRedirectUrl(
          clientApp.redirectUrl,
          code,
          state,
        );
        if (request.headers.accept === "application/json") {
          return reply.status(200).send({ redirectUrl: redirectTarget });
        }
        return reply.redirect(redirectTarget);
      } catch (error) {
        if (error instanceof InvalidUrlError) {
          return reply.status(400).send({ message: error.message });
        }
        if (isUniqueConstraintError(error)) {
          return reply.status(409).send({ message: "Email already exists" });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  // 2c. Clear SSO session cookie
  app.post(
    "/logout",
    {
      schema: {
        tags: ["SSO"],
        summary: "Clear SSO session cookie",
        description: "Logs the user out of the SSO service by clearing the HttpOnly SSO session cookie.",
        response: {
          200: ssoSchemas.responses.message,
        },
      },
    },
    async (_request, reply) => {
      clearSessionCookie(reply);
      reply.header("Cache-Control", "no-store");
      return reply.status(200).send({ message: "Logged out" });
    },
  );

  // 3. Server-to-server token exchange: look up client appSecret from ?client=, verify client JWT, return user JWT signed with appSecret
  app.post<{ Querystring: TokenExchangeQuery; Body: TokenExchangePayload }>(
    "/token",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["SSO"],
        summary: "Exchange authorization code JWT for access token",
        description:
          "Server-to-server endpoint. Accepts the client app ID via the `client` query parameter and an HS256 JWT signed with that client app's appSecret containing the authorization code in the body. Looks up the client app's secret to verify and decode the token, validates the single-use code, loads the user, and returns an access token JWT signed with the same appSecret.",
        querystring: ssoSchemas.request.tokenQuery,
        body: ssoSchemas.request.tokenBody,
        response: {
          200: ssoSchemas.responses.token,
          400: ssoSchemas.responses.error,
          401: ssoSchemas.responses.error,
          404: ssoSchemas.responses.error,
          409: ssoSchemas.responses.error,
          429: ssoSchemas.responses.error,
          500: ssoSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const result = await ssoServices.exchangeToken(
          app.jwt,
          request.query.client,
          request.body.token,
        );
        return reply.status(200).send(result);
      } catch (error) {
        if (error instanceof SsoError) {
          return reply
            .status(error.statusCode)
            .send({ message: error.message });
        }
        if (error instanceof LegacyAppSecretError) {
          return reply.status(409).send({ message: error.message });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );
};

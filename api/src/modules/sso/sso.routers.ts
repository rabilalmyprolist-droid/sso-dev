import type { FastifyPluginAsync } from "fastify";
import { LegacyAppSecretError } from "../../shared/app-secret.js";
import { appRegisterServices } from "../app-registers/app-register.services.js";
import { authServices } from "../auth/auth.services.js";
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

  // 1. Entry point from client app: validate clientId and redirect to SSO login UI
  app.get<{ Querystring: AuthorizeQuery }>(
    "/authorize",
    {
      schema: {
        tags: ["SSO"],
        summary: "Initiate SSO login",
        description:
          "Validates the client ID and redirects the user to the SSO login screen with clientId in the query string.",
        querystring: ssoSchemas.request.authorizeQuery,
        response: {
          302: {
            description: "Redirect to SSO login screen",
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
        const { clientId, state } = request.query;
        const clientApp = await appRegisterServices.getByAppId(clientId);
        if (!clientApp) {
          return reply
            .status(404)
            .send({ message: "Client application not found" });
        }

        const loginUrl = ssoServices.buildLoginRedirectUrl(
          clientApp.appId,
          state,
        );
        return reply.redirect(loginUrl);
      } catch (error) {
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
        });
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  // 2. Credential verification: issue single-use code and redirect to client redirectUrl
  app.post<{ Body: SsoLoginPayload }>(
    "/login",
    {
      schema: {
        tags: ["SSO"],
        summary: "Authenticate user and redirect with authorization code",
        description:
          "Validates user credentials against the database, stores a short-lived authorization code mapped to clientId and userId in memory, and redirects the user to the client app's redirectUrl with the code. Returns JSON { redirectUrl } when Accept: application/json is sent.",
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
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  // 2b. Account creation via SSO: create user, issue single-use code, and redirect to client redirectUrl
  app.post<{ Body: SsoSignUpPayload }>(
    "/sign-up",
    {
      schema: {
        tags: ["SSO"],
        summary: "Register user via SSO and redirect with authorization code",
        description:
          "Creates a new user account with the default 'user' role, stores a short-lived authorization code mapped to clientId and userId in memory, and redirects the user to the client app's redirectUrl with the code. Returns JSON { redirectUrl } when Accept: application/json is sent.",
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
        if (isUniqueConstraintError(error)) {
          return reply.status(409).send({ message: "Email already exists" });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  // 3. Server-to-server token exchange: look up client appSecret from ?client=, verify client JWT, return user JWT signed with appSecret
  app.post<{ Querystring: TokenExchangeQuery; Body: TokenExchangePayload }>(
    "/token",
    {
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

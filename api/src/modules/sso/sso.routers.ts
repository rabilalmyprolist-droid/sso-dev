import type { FastifyPluginAsync } from "fastify";
import { LegacyAppSecretError } from "../../shared/app-secret.js";
import { appRegisterServices } from "../app-registers/app-register.services.js";
import { authServices } from "../auth/auth.services.js";
import ssoSchemas from "./sso.schemas.json" with { type: "json" };
import {
  type AuthorizeQuery,
  SsoError,
  type SsoLoginPayload,
  type TokenExchangePayload,
  type TokenExchangeQuery,
  ssoServices,
} from "./sso.services.js";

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

  // 2. Credential verification: issue single-use code and redirect to client redirectUrl
  app.post<{ Body: SsoLoginPayload }>(
    "/login",
    {
      schema: {
        tags: ["SSO"],
        summary: "Authenticate user and redirect with authorization code",
        description:
          "Validates user credentials against the database, stores a short-lived authorization code mapped to clientId and userId in memory, and redirects the user to the client app's redirectUrl with the code.",
        body: ssoSchemas.request.loginBody,
        response: {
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
        return reply.redirect(redirectTarget);
      } catch (error) {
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

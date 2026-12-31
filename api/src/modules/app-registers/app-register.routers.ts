import { FastifyPluginAsync } from "fastify";
import { requireAuth } from "../../shared/auth.middleware.js";
import { requireRoles } from "../../shared/role.middleware.js";
import { InvalidAppLogoError } from "../../shared/app-logo.js";
import { InvalidUrlError } from "../../shared/url.js";
import appRegisterSchemas from "./app-register.schemas.json" with { type: "json" };
import {
  CreateAppRegisterPayload,
  UpdateAppRegisterPayload,
  appRegisterServices,
} from "./app-register.services.js";

type IdParams = { id: number };
type ListQuery = { limit?: number; offset?: number };

const getUniqueConstraintMessage = (error: unknown): string | null => {
  if (!error || typeof error !== "object") return null;

  const record = error as { code?: unknown; message?: unknown; cause?: unknown };
  const cause =
    record.cause && typeof record.cause === "object"
      ? (record.cause as { code?: unknown; message?: unknown })
      : undefined;

  const code = record.code ?? cause?.code;
  if (code !== "SQLITE_CONSTRAINT_UNIQUE" && code !== "SQLITE_CONSTRAINT") {
    return null;
  }

  const rawMessage = String(cause?.message ?? record.message ?? "");
  if (rawMessage.includes("app_register.name")) {
    return "App name already exists";
  }
  if (rawMessage.includes("app_register.redirect_url")) {
    return "Redirect URL already exists";
  }
  if (rawMessage.includes("app_register.web_hook_url")) {
    return "Webhook URL already exists";
  }
  if (rawMessage.includes("app_register.app_id")) {
    return "App ID already exists";
  }
  return "App registration already exists";
};

const getOwnerFilter = (roles: string[], userId: number): number | undefined =>
  roles.includes("superadmin") || roles.includes("admin")
    ? undefined
    : userId;

const isForeignKeyConstraintError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; cause?: unknown };
  if (record.code === "SQLITE_CONSTRAINT_FOREIGNKEY") return true;
  if (record.cause && typeof record.cause === "object") {
    const cause = record.cause as { code?: unknown };
    return cause.code === "SQLITE_CONSTRAINT_FOREIGNKEY";
  }
  return false;
};

export const appRegisterRouters: FastifyPluginAsync = async (app) => {
  app.addHook("onRequest", requireAuth);
  app.addHook("onRequest", requireRoles("superadmin", "admin", "user"));

  app.post<{ Body: CreateAppRegisterPayload }>(
    "/",
    {
      schema: {
        tags: ["App Registers"],
        security: [{ bearerAuth: [] }],
        summary: "Register app",
        description:
          "Registers a new SSO client app owned by the authenticated user and returns its generated appId and plaintext appSecret once.",
        body: appRegisterSchemas.request.createBody,
        response: {
          201: appRegisterSchemas.responses.appRegisterWithSecret,
          400: appRegisterSchemas.responses.error,
          401: appRegisterSchemas.responses.error,
          403: appRegisterSchemas.responses.error,
          404: appRegisterSchemas.responses.error,
          409: appRegisterSchemas.responses.error,
          500: appRegisterSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const createdApp = await appRegisterServices.create(
          request.body,
          request.user.id,
        );
        return reply.status(201).send(createdApp);
      } catch (error) {
        if (
          error instanceof InvalidAppLogoError ||
          error instanceof InvalidUrlError
        ) {
          return reply.status(400).send({ message: error.message });
        }
        if (isForeignKeyConstraintError(error)) {
          return reply.status(404).send({ message: "User not found" });
        }
        const conflictMessage = getUniqueConstraintMessage(error);
        if (conflictMessage) {
          return reply.status(409).send({ message: conflictMessage });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.get<{ Querystring: ListQuery }>(
    "/",
    {
      schema: {
        tags: ["App Registers"],
        security: [{ bearerAuth: [] }],
        summary: "List registered apps",
        description:
          "Returns a paginated list of registered apps without appSecret. Users with only the 'user' role only see apps they created.",
        querystring: appRegisterSchemas.request.listQuery,
        response: {
          200: appRegisterSchemas.responses.list,
          400: appRegisterSchemas.responses.error,
          401: appRegisterSchemas.responses.error,
          403: appRegisterSchemas.responses.error,
          500: appRegisterSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const createdBy = getOwnerFilter(request.user.roles, request.user.id);
        const appsList = await appRegisterServices.list({
          ...request.query,
          createdBy,
        });
        return reply.status(200).send(appsList);
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.get<{ Params: IdParams }>(
    "/:id",
    {
      schema: {
        tags: ["App Registers"],
        security: [{ bearerAuth: [] }],
        summary: "Get registered app by ID",
        description:
          "Returns a single registered app by ID without appSecret. Users with only the 'user' role can only access apps they created.",
        params: appRegisterSchemas.request.params,
        response: {
          200: appRegisterSchemas.responses.appRegister,
          400: appRegisterSchemas.responses.error,
          401: appRegisterSchemas.responses.error,
          403: appRegisterSchemas.responses.error,
          404: appRegisterSchemas.responses.error,
          500: appRegisterSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const createdBy = getOwnerFilter(request.user.roles, request.user.id);
        const registeredApp = await appRegisterServices.getById(
          request.params.id,
          createdBy,
        );
        if (!registeredApp) {
          return reply
            .status(404)
            .send({ message: "Registered app not found" });
        }
        return reply.status(200).send(registeredApp);
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.patch<{ Params: IdParams; Body: UpdateAppRegisterPayload }>(
    "/:id",
    {
      schema: {
        tags: ["App Registers"],
        security: [{ bearerAuth: [] }],
        summary: "Update registered app",
        description:
          "Updates the name, redirectUrl, and/or webHookUrl of a registered app. Users with only the 'user' role can only update apps they created.",
        params: appRegisterSchemas.request.params,
        body: appRegisterSchemas.request.updateBody,
        response: {
          200: appRegisterSchemas.responses.appRegister,
          400: appRegisterSchemas.responses.error,
          401: appRegisterSchemas.responses.error,
          403: appRegisterSchemas.responses.error,
          404: appRegisterSchemas.responses.error,
          409: appRegisterSchemas.responses.error,
          500: appRegisterSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const createdBy = getOwnerFilter(request.user.roles, request.user.id);
        const updatedApp = await appRegisterServices.update(
          request.params.id,
          request.body,
          createdBy,
        );
        if (!updatedApp) {
          return reply
            .status(404)
            .send({ message: "Registered app not found" });
        }
        return reply.status(200).send(updatedApp);
      } catch (error) {
        if (
          error instanceof InvalidAppLogoError ||
          error instanceof InvalidUrlError
        ) {
          return reply.status(400).send({ message: error.message });
        }
        const conflictMessage = getUniqueConstraintMessage(error);
        if (conflictMessage) {
          return reply.status(409).send({ message: conflictMessage });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.post<{ Params: IdParams }>(
    "/:id/rotate-secret",
    {
      schema: {
        tags: ["App Registers"],
        security: [{ bearerAuth: [] }],
        summary: "Rotate app secret",
        description:
          "Generates a new appSecret, stores its hash, and returns the plaintext secret once. Users with only the 'user' role can only rotate secrets for apps they created.",
        params: appRegisterSchemas.request.params,
        response: {
          200: appRegisterSchemas.responses.appRegisterWithSecret,
          400: appRegisterSchemas.responses.error,
          401: appRegisterSchemas.responses.error,
          403: appRegisterSchemas.responses.error,
          404: appRegisterSchemas.responses.error,
          500: appRegisterSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const createdBy = getOwnerFilter(request.user.roles, request.user.id);
        const updatedApp = await appRegisterServices.rotateSecret(
          request.params.id,
          createdBy,
        );
        if (!updatedApp) {
          return reply
            .status(404)
            .send({ message: "Registered app not found" });
        }
        return reply.status(200).send(updatedApp);
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.delete<{ Params: IdParams }>(
    "/:id",
    {
      schema: {
        tags: ["App Registers"],
        security: [{ bearerAuth: [] }],
        summary: "Delete registered app",
        description:
          "Deletes a registered app by ID. Users with only the 'user' role can only delete apps they created.",
        params: appRegisterSchemas.request.params,
        response: {
          200: appRegisterSchemas.responses.message,
          400: appRegisterSchemas.responses.error,
          401: appRegisterSchemas.responses.error,
          403: appRegisterSchemas.responses.error,
          404: appRegisterSchemas.responses.error,
          500: appRegisterSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const createdBy = getOwnerFilter(request.user.roles, request.user.id);
        const deleted = await appRegisterServices.remove(
          request.params.id,
          createdBy,
        );
        if (!deleted) {
          return reply
            .status(404)
            .send({ message: "Registered app not found" });
        }
        return reply.status(200).send({ message: "Registered app deleted" });
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );
};

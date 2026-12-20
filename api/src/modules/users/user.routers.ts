import { FastifyPluginAsync } from "fastify";
import { requireAuth } from "../../shared/auth.middleware.js";
import { requireRoles } from "../../shared/role.middleware.js";
import userSchemas from "./user.schemas.json" with { type: "json" };
import {
  CreateUserPayload,
  UpdateUserPayload,
  userServices,
} from "./user.services.js";

type IdParams = { id: number };
type ListQuery = { limit?: number; offset?: number };
type SearchQuery = { q: string; limit?: number; offset?: number };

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

export const userRouters: FastifyPluginAsync = async (app) => {
  app.addHook("onRequest", requireAuth);
  app.addHook("onRequest", requireRoles("superadmin", "admin"));

  app.post<{ Body: CreateUserPayload }>(
    "/",
    {
      schema: {
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        summary: "Create user",
        description: "Creates a new user with a hashed password.",
        body: userSchemas.request.createBody,
        response: {
          201: userSchemas.responses.user,
          400: userSchemas.responses.error,
          401: userSchemas.responses.error,
          403: userSchemas.responses.error,
          409: userSchemas.responses.error,
          500: userSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const createdUser = await userServices.create(request.body);
        return reply.status(201).send(createdUser);
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          return reply.status(409).send({ message: "Email already exists" });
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
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        summary: "List users",
        description: "Returns a paginated list of users.",
        querystring: userSchemas.request.listQuery,
        response: {
          200: userSchemas.responses.list,
          400: userSchemas.responses.error,
          401: userSchemas.responses.error,
          403: userSchemas.responses.error,
          500: userSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const usersList = await userServices.list(request.query);
        return reply.status(200).send(usersList);
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.get<{ Querystring: SearchQuery }>(
    "/search",
    {
      schema: {
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        summary: "Search users",
        description: "Searches users by name or email (case-insensitive substring match).",
        querystring: userSchemas.request.searchQuery,
        response: {
          200: userSchemas.responses.list,
          400: userSchemas.responses.error,
          401: userSchemas.responses.error,
          403: userSchemas.responses.error,
          500: userSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const usersList = await userServices.search(request.query);
        return reply.status(200).send(usersList);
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
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        summary: "Get user by ID",
        description: "Returns a single user by ID.",
        params: userSchemas.request.params,
        response: {
          200: userSchemas.responses.user,
          400: userSchemas.responses.error,
          401: userSchemas.responses.error,
          403: userSchemas.responses.error,
          404: userSchemas.responses.error,
          500: userSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const user = await userServices.getById(request.params.id);
        if (!user) {
          return reply.status(404).send({ message: "User not found" });
        }
        return reply.status(200).send(user);
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.patch<{ Params: IdParams; Body: UpdateUserPayload }>(
    "/:id",
    {
      schema: {
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        summary: "Update user",
        description: "Updates one or more fields of an existing user.",
        params: userSchemas.request.params,
        body: userSchemas.request.updateBody,
        response: {
          200: userSchemas.responses.user,
          400: userSchemas.responses.error,
          401: userSchemas.responses.error,
          403: userSchemas.responses.error,
          404: userSchemas.responses.error,
          409: userSchemas.responses.error,
          500: userSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const updatedUser = await userServices.update(
          request.params.id,
          request.body,
        );
        if (!updatedUser) {
          return reply.status(404).send({ message: "User not found" });
        }
        return reply.status(200).send(updatedUser);
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          return reply.status(409).send({ message: "Email already exists" });
        }
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.delete<{ Params: IdParams }>(
    "/:id",
    {
      schema: {
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        summary: "Delete user",
        description: "Deletes a user by ID.",
        params: userSchemas.request.params,
        response: {
          200: userSchemas.responses.message,
          400: userSchemas.responses.error,
          401: userSchemas.responses.error,
          403: userSchemas.responses.error,
          404: userSchemas.responses.error,
          500: userSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const deleted = await userServices.remove(request.params.id);
        if (!deleted) {
          return reply.status(404).send({ message: "User not found" });
        }
        return reply.status(200).send({ message: "User deleted" });
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );
};

import { FastifyPluginAsync } from "fastify";
import { requireAuth } from "../../shared/auth.middleware.js";
import { requireRoles } from "../../shared/role.middleware.js";
import roleSchemas from "./role.schemas.json" with { type: "json" };
import {
  CreateRolePayload,
  UpdateRolePayload,
  roleServices,
} from "./role.services.js";

type IdParams = { id: number };
type ListQuery = { limit?: number; offset?: number };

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

export const roleRouters: FastifyPluginAsync = async (app) => {
  app.addHook("onRequest", requireAuth);
  app.addHook("onRequest", requireRoles("superadmin"));

  app.post<{ Body: CreateRolePayload }>(
    "/",
    {
      schema: {
        tags: ["Roles"],
        security: [{ bearerAuth: [] }],
        summary: "Create role",
        description: "Assigns a role to a user (defaults to 'user').",
        body: roleSchemas.request.createBody,
        response: {
          201: roleSchemas.responses.role,
          400: roleSchemas.responses.error,
          401: roleSchemas.responses.error,
          403: roleSchemas.responses.error,
          404: roleSchemas.responses.error,
          500: roleSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const createdRole = await roleServices.create(request.body);
        return reply.status(201).send(createdRole);
      } catch (error) {
        if (isForeignKeyConstraintError(error)) {
          return reply.status(404).send({ message: "User not found" });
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
        tags: ["Roles"],
        security: [{ bearerAuth: [] }],
        summary: "List roles",
        description: "Returns a paginated list of roles.",
        querystring: roleSchemas.request.listQuery,
        response: {
          200: roleSchemas.responses.list,
          400: roleSchemas.responses.error,
          401: roleSchemas.responses.error,
          403: roleSchemas.responses.error,
          500: roleSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const rolesList = await roleServices.list(request.query);
        return reply.status(200).send(rolesList);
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
        tags: ["Roles"],
        security: [{ bearerAuth: [] }],
        summary: "Get role by ID",
        description: "Returns a single role by ID.",
        params: roleSchemas.request.params,
        response: {
          200: roleSchemas.responses.role,
          400: roleSchemas.responses.error,
          401: roleSchemas.responses.error,
          403: roleSchemas.responses.error,
          404: roleSchemas.responses.error,
          500: roleSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const role = await roleServices.getById(request.params.id);
        if (!role) {
          return reply.status(404).send({ message: "Role not found" });
        }
        return reply.status(200).send(role);
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );

  app.patch<{ Params: IdParams; Body: UpdateRolePayload }>(
    "/:id",
    {
      schema: {
        tags: ["Roles"],
        security: [{ bearerAuth: [] }],
        summary: "Update role",
        description: "Updates an existing role record.",
        params: roleSchemas.request.params,
        body: roleSchemas.request.updateBody,
        response: {
          200: roleSchemas.responses.role,
          400: roleSchemas.responses.error,
          401: roleSchemas.responses.error,
          403: roleSchemas.responses.error,
          404: roleSchemas.responses.error,
          500: roleSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const updatedRole = await roleServices.update(
          request.params.id,
          request.body,
        );
        if (!updatedRole) {
          return reply.status(404).send({ message: "Role not found" });
        }
        return reply.status(200).send(updatedRole);
      } catch (error) {
        if (isForeignKeyConstraintError(error)) {
          return reply.status(404).send({ message: "User not found" });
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
        tags: ["Roles"],
        security: [{ bearerAuth: [] }],
        summary: "Delete role",
        description: "Deletes a role by ID.",
        params: roleSchemas.request.params,
        response: {
          200: roleSchemas.responses.message,
          400: roleSchemas.responses.error,
          401: roleSchemas.responses.error,
          403: roleSchemas.responses.error,
          404: roleSchemas.responses.error,
          500: roleSchemas.responses.error,
        },
      },
    },
    async (request, reply) => {
      try {
        const deleted = await roleServices.remove(request.params.id);
        if (!deleted) {
          return reply.status(404).send({ message: "Role not found" });
        }
        return reply.status(200).send({ message: "Role deleted" });
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );
};

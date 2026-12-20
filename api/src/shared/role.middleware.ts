import type { FastifyReply, FastifyRequest } from "fastify";
import type { Role } from "../../database/schema.js";
import "./auth.middleware.js";

export type UserRole = Role["role"];

export const requireRoles = (...allowedRoles: UserRole[]) => {
  if (allowedRoles.length === 0) {
    throw new Error("requireRoles requires at least one role");
  }

  const allowedRoleSet = new Set<string>(allowedRoles);

  return async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    const user = request.user;
    if (!user || !Array.isArray(user.roles)) {
      return reply.status(401).send({ message: "Authentication required" });
    }

    const hasAllowedRole = user.roles.some((role) => allowedRoleSet.has(role));
    if (!hasAllowedRole) {
      return reply.status(403).send({ message: "Insufficient permissions" });
    }
  };
};

import fastify, { type FastifyInstance } from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import fastifyJwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import {
  formatJwtUser,
  getJwtExpiresInSeconds,
  getJwtSecret,
} from "./src/shared/auth.middleware.js";
import { getSessionCookieName } from "./src/shared/cookie.js";
import { userRouters } from "./src/modules/users/user.routers.js";
import { roleRouters } from "./src/modules/roles/role.routers.js";
import { appRegisterRouters } from "./src/modules/app-registers/app-register.routers.js";
import { appLogoRouters } from "./src/modules/app-registers/app-logo.routers.js";
import { authRouters } from "./src/modules/auth/auth.routers.js";
import { ssoRouters } from "./src/modules/sso/sso.routers.js";

const envToLogger = {
  development: {
    transport: {
      target: "pino-pretty",
      options: {
        translateTime: "HH:MM:ss Z",
        ignore: "pid,hostname",
        colorize: true,
      },
    },
  },
  production: true,
  test: false,
};

const app: FastifyInstance = fastify({
  logger: envToLogger[process.env.NODE_ENV as keyof typeof envToLogger] ?? true,
});

await app.register(swagger, {
  openapi: {
    openapi: "3.1.0",
    info: {
      title: "SSO API",
      description: "API documentation for the SSO service",
      version: "1.0.0",
    },
    tags: [
      { name: "Auth", description: "Authentication endpoints" },
      {
        name: "SSO",
        description: "Single Sign-On authorization and token exchange endpoints",
      },
      { name: "Users", description: "User management endpoints" },
      { name: "Roles", description: "Role management endpoints" },
      {
        name: "App Registers",
        description: "Registered SSO client app endpoints",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: getSessionCookieName(),
        },
      },
    },
  },
});

await app.register(swaggerUi, {
  routePrefix: "/docs",
});

await app.register(fastifyJwt, {
  secret: getJwtSecret(),
  sign: {
    algorithm: "HS256",
    expiresIn: getJwtExpiresInSeconds(),
  },
  verify: {
    algorithms: ["HS256"],
  },
  formatUser: formatJwtUser,
});

app.get(
  "/",
  {
    schema: {
      summary: "Root health check",
      response: {
        200: {
          type: "object",
          properties: {
            message: { type: "string" },
          },
          required: ["message"],
        },
      },
    },
  },
  async (request, reply) => {
    reply.status(200).send({ message: "Hello from root" });
  },
);

await app.register(rateLimit, {
  max: 100,
  timeWindow: "1 minute",
  errorResponseBuilder: (_request, context) => ({
    statusCode: 429,
    message: `Too many requests. Please try again in ${context.after}.`,
  }),
});

await app.register(authRouters, { prefix: "/auth" });
await app.register(ssoRouters, { prefix: "/sso" });
await app.register(userRouters, { prefix: "/users" });
await app.register(roleRouters, { prefix: "/roles" });
await app.register(appLogoRouters, { prefix: "/app-logos" });
await app.register(appRegisterRouters, { prefix: "/app-registers" });

app.listen({ port: 4000 }, (err, address) => {
  console.log(`Server is running on ${address}`);
});

import fastify, { type FastifyInstance } from "fastify";
import fastifyJwt from "@fastify/jwt";

const PORT = Number(process.env.PORT || 5000);
const SSO_API_URL = (process.env.SSO_API_URL || "http://localhost:4000").replace(
  /\/$/,
  "",
);
const SSO_APP_ID = process.env.SSO_APP_ID || "";
const SSO_APP_SECRET = process.env.SSO_APP_SECRET || "";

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

export async function buildApp(): Promise<FastifyInstance> {
  if (!SSO_APP_ID || !SSO_APP_SECRET) {
    console.warn(
      "SSO_APP_ID or SSO_APP_SECRET is not set. Set them before testing SSO routes.",
    );
  }

  const app = fastify({
    logger: envToLogger[process.env.NODE_ENV as keyof typeof envToLogger] ?? true,
  });

  await app.register(fastifyJwt, {
    secret: SSO_APP_SECRET || "dev-placeholder-secret",
    sign: {
      algorithm: "HS256",
    },
    verify: {
      algorithms: ["HS256"],
    },
  });

  // 1. Redirect user to SSO server authorize endpoint
  app.get<{ Querystring: { state?: string } }>(
    "/login",
    {
      schema: {
        querystring: {
          type: "object",
          properties: {
            state: { type: "string", maxLength: 512 },
          },
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      if (!SSO_APP_ID) {
        return reply.status(500).send({ message: "SSO_APP_ID is not configured" });
      }

      const authorizeUrl = new URL("/sso/authorize", SSO_API_URL);
      authorizeUrl.searchParams.set("clientId", SSO_APP_ID);
      if (request.query.state) {
        authorizeUrl.searchParams.set("state", request.query.state);
      }

      return reply.redirect(authorizeUrl.toString());
    },
  );

  // 2. Exchange authorization code for access token via SSO server
  app.post<{ Body: { code: string } }>(
    "/exchange-token",
    {
      schema: {
        body: {
          type: "object",
          properties: {
            code: { type: "string", minLength: 1, maxLength: 512 },
          },
          required: ["code"],
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      if (!SSO_APP_ID || !SSO_APP_SECRET) {
        return reply
          .status(500)
          .send({ message: "SSO_APP_ID or SSO_APP_SECRET is not configured" });
      }

      const clientToken = app.jwt.sign(
        { code: request.body.code },
        { expiresIn: 60 },
      );

      const tokenUrl = new URL("/sso/token", SSO_API_URL);
      tokenUrl.searchParams.set("client", SSO_APP_ID);

      try {
        const response = await fetch(tokenUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: clientToken }),
        });

        const data = await response.json().catch(() => ({
          message: `SSO token exchange failed (${response.status})`,
        }));

        return reply.status(response.status).send(data);
      } catch (error) {
        request.log.error(error);
        return reply
          .status(502)
          .send({ message: "Unable to reach SSO server" });
      }
    },
  );

  // 3. Verify & decode the access token JWT and return raw user claims
  app.get("/me", async (request, reply) => {
    if (!SSO_APP_SECRET) {
      return reply
        .status(500)
        .send({ message: "SSO_APP_SECRET is not configured" });
    }

    try {
      await request.jwtVerify();
      return reply.status(200).send(request.user);
    } catch {
      return reply.status(401).send({ message: "Invalid or expired token" });
    }
  });

  return app;
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isEntrypoint) {
  const app = await buildApp();
  app.listen({ port: PORT }, (err, address) => {
    if (err) {
      app.log.error(err);
      process.exit(1);
    }
    console.log(`Client1 API is running on ${address}`);
  });
}

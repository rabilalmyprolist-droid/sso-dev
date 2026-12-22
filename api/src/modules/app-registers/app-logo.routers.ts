import type { FastifyPluginAsync } from "fastify";
import { readAppLogoFile } from "../../shared/app-logo.js";

type LogoParams = { filename: string };

export const appLogoRouters: FastifyPluginAsync = async (app) => {
  app.get<{ Params: LogoParams }>(
    "/:filename",
    {
      schema: {
        tags: ["App Registers"],
        summary: "Get uploaded app logo image",
        description:
          "Publicly serves an uploaded client application logo image by its generated filename.",
        params: {
          type: "object",
          properties: {
            filename: { type: "string", minLength: 1, maxLength: 64 },
          },
          required: ["filename"],
          additionalProperties: false,
        },
        response: {
          404: {
            type: "object",
            properties: { message: { type: "string" } },
            required: ["message"],
          },
          500: {
            type: "object",
            properties: { message: { type: "string" } },
            required: ["message"],
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const logoFile = await readAppLogoFile(request.params.filename);
        if (!logoFile) {
          return reply.status(404).send({ message: "Logo not found" });
        }

        return reply
          .header("Content-Type", logoFile.contentType)
          .header("X-Content-Type-Options", "nosniff")
          .header("Cache-Control", "public, max-age=31536000, immutable")
          .status(200)
          .send(logoFile.bytes);
      } catch (error) {
        request.log.error(error);
        return reply.status(500).send({ message: "Internal server error" });
      }
    },
  );
};

import fastify from "fastify";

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

const app = fastify({
  logger:
    envToLogger[process.env.NODE_ENV as keyof typeof envToLogger] ?? true,
});

app.get("/", async (request, reply) => {
  reply.status(200).send({ message: "Hello from root" });
});

app.listen({ port: 4000 }, (err, address) => {
  console.log(`Server is running on ${address}`);
});

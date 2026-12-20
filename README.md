# SSO Service & Console

A Single Sign-On (SSO) backend API and management dashboard organized as two apps in this repository:

- **`api/`** — Fastify 5, TypeScript, Drizzle ORM, SQLite (`better-sqlite3`), JWT authentication, RBAC, and Swagger UI.
- **`ui/`** — React 19, Vite 7, TypeScript, Tailwind CSS v4, and Lucide icons.

## Prerequisites

Install the following on the target machine before setting up the project:

- **[Git](https://git-scm.com/)**
- **[Bun](https://bun.sh/)** — Used for package installation (`bun.lock` in both `api/` and `ui/`) and `bunx` scripts in `api/package.json`.
- **[Node.js](https://nodejs.org/)** (LTS, e.g. 20+) — Required by `api` when running the compiled production server (`node dist/app.js`) and `better-sqlite3` native module.

> **Note:** On minimal Linux systems, `better-sqlite3` may require build tools (`python3`, `make`, `g++`) if a prebuilt binary is not available for your Node.js version/platform.

## Project Structure

```text
sso/
├── api/
│   ├── app.ts                 # Fastify entry point (listens on port 4000)
│   ├── drizzle.config.ts      # Drizzle Kit SQLite configuration
│   ├── database/
│   │   ├── app.db             # SQLite database file (tracked in git)
│   │   ├── index.ts           # Database connection
│   │   └── schema.ts          # users, app_register, and roles tables
│   └── src/
│       ├── modules/           # auth, users, roles, app-registers
│       └── shared/            # auth middleware, role middleware, password helper
└── ui/
    ├── index.html
    ├── vite.config.ts         # Dev server (port 5173) with /api proxy -> :4000
    └── src/
        ├── App.tsx            # Hash-routed dashboard with role-based guards
        ├── components/        # Layout & shared UI primitives
        ├── lib/               # API client, Auth context, Theme context
        └── pages/             # Auth, Overview, Apps, Users, Roles
```

## Setup on a New Machine

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd sso
```

### 2. Install dependencies

Install packages separately in `api/` and `ui/`:

```bash
cd api
bun install

cd ../ui
bun install
```

### 3. Database setup

The repository currently tracks `api/database/app.db`, so you can run the API right away after cloning.

If you want to **start with a fresh database** or **apply schema changes** (note that `api/drizzle/` is gitignored, so you must generate migrations before migrating):

```bash
cd api
rm -f database/app.db          # Only if you want to wipe and start fresh
bun run db:generate
bun run db:migrate
```

### 4. Environment variables

The API reads environment variables directly from `process.env` (**it does not automatically load a `.env` file**). Export them in your shell or pass them inline when starting the server.

#### API (`api/`)

| Variable         | Required          | Default                              | Description                                                                                |
| ---------------- | ----------------- | ------------------------------------ | ------------------------------------------------------------------------------------------ |
| `JWT_SECRET`     | Yes in production | Ephemeral random secret in dev       | Secret used to sign and verify HS256 JWT tokens.                                           |
| `JWT_EXPIRES_IN` | No                | `3600`                               | JWT expiration time in seconds (must be a positive integer).                               |
| `DATABASE_URL`   | No                | `./database/app.db`                  | Path to the SQLite database file (also supports `file:` prefix).                           |
| `NODE_ENV`       | No                | Set to `development` by `dev` script | Controls logging (`pino-pretty` in development) and enforces `JWT_SECRET` in `production`. |

#### UI (`ui/`)

| Variable       | Required | Default | Description                                                                                             |
| -------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL` | No       | `/api`  | Base URL for API requests. Leave unset in development to use the Vite proxy to `http://localhost:4000`. |

## Running in Development

Open two terminals from the repository root.

**Terminal 1 — Start the API server (`http://localhost:4000`):**

```bash
cd api
JWT_SECRET="replace-with-a-dev-secret" bun run dev
```

_(You can omit `JWT_SECRET` in development, but a new random secret is generated on every restart, which invalidates previously issued tokens.)_

**Terminal 2 — Start the UI dev server (`http://localhost:5173`):**

```bash
cd ui
bun run dev
```

Once both are running:

- **SSO Console (UI):** http://localhost:5173
- **API Root / Health Check:** http://localhost:4000/
- **Swagger API Docs:** http://localhost:4000/docs

In development, Vite proxies all UI requests from `/api/*` to `http://localhost:4000/*` (configured in `ui/vite.config.ts`).

## Building & Running in Production

### API

```bash
cd api
bun run build
NODE_ENV=production JWT_SECRET="replace-with-a-strong-random-secret" bun run start
```

You can generate a strong secret with:

```bash
openssl rand -hex 32
```

> If you store API env vars in a `.env` file for production, pass it explicitly (for example: `node --env-file=.env dist/app.js` on Node 20.6+) or load it via your process manager/container environment.

### UI

```bash
cd ui
VITE_API_URL="https://your-api-domain.com" bun run build
```

This outputs static assets to `ui/dist/`. To preview the production build locally:

```bash
cd ui
bun run preview
```

> **Note:** The API does not currently configure CORS headers. In production, either serve the UI and API behind the same origin/reverse proxy (routing `/api` to port `4000`) or configure CORS on the API/proxy.

## Available Scripts

### `api/`

| Command               | Description                                               |
| --------------------- | --------------------------------------------------------- |
| `bun run dev`         | Start Fastify in watch mode with `tsx` and pretty logging |
| `bun run build`       | Compile TypeScript into `api/dist/`                       |
| `bun run start`       | Run the compiled server (`node dist/app.js`)              |
| `bun run db:generate` | Generate Drizzle SQLite migrations into `api/drizzle/`    |
| `bun run db:migrate`  | Apply generated migrations to the SQLite database         |

### `ui/`

| Command           | Description                                                     |
| ----------------- | --------------------------------------------------------------- |
| `bun run dev`     | Start Vite dev server on port `5173`                            |
| `bun run build`   | Type-check (`tsc -b`) and build production bundle to `ui/dist/` |
| `bun run preview` | Preview the built bundle locally                                |

## API Routes & Access Control

| Prefix           | Required Roles                | Purpose                                          |
| ---------------- | ----------------------------- | ------------------------------------------------ |
| `GET /`          | Public                        | Root health check                                |
| `GET /docs`      | Public                        | Swagger UI documentation                         |
| `/auth`          | Public                        | `POST /auth/sign-up`, `POST /auth/login`         |
| `/app-registers` | `superadmin`, `admin`, `user` | Manage registered client apps and rotate secrets |
| `/users`         | `superadmin`, `admin`         | List, search, create, update, and delete users   |
| `/roles`         | `superadmin`                  | List, assign, update, and delete user roles      |

All protected routes require an `Authorization: Bearer <token>` header.

New accounts created via `POST /auth/sign-up` are automatically assigned the **`user`** role. To access `/users` or `/roles` on a fresh database, promote a user's row in the `roles` table (using SQLite/Drizzle tooling) to `admin` or `superadmin`, then log in again to get a token with the updated role.

## Troubleshooting

- **Logged out every time the API restarts in dev:** Set a fixed `JWT_SECRET` when running `bun run dev`.
- **`JWT_SECRET environment variable must be set in production`:** Export `JWT_SECRET` when `NODE_ENV=production`.
- **`bun run db:migrate` does nothing or fails on a fresh clone:** `api/drizzle/` is gitignored; run `bun run db:generate` before `bun run db:migrate`.
- **UI requests fail with proxy/connection errors:** Confirm the API is running on `http://localhost:4000` before using `http://localhost:5173`.
- **`better-sqlite3` install or runtime error:** Ensure Node.js and Bun are up to date, and try reinstalling in `api/` after installing native build tools (`python3`, `make`, `g++`).

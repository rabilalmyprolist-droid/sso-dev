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
│       ├── modules/           # auth, sso, users, roles, app-registers
│       └── shared/            # auth middleware, role middleware, app-secret, password helper
└── ui/
    ├── index.html
    ├── vite.config.ts         # Dev server (port 5173) with /api proxy -> :4000
    └── src/
        ├── App.tsx            # Hash-routed dashboard + dedicated SSO login/sign-up routes
        ├── components/        # Layout, SsoAuthLayout & shared UI primitives
        ├── lib/               # API client, Auth context, Theme context
        └── pages/             # Auth, SsoLogin, SsoSignUp, Overview, Apps, Users, Roles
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
| `JWT_SECRET`                | Yes in production | Ephemeral random secret in dev | Secret used to sign and verify the SSO Console's HS256 JWT tokens (and fallback encryption key for stored app secrets). |
| `JWT_EXPIRES_IN`            | No                | `3600`                         | JWT expiration time in seconds (must be a positive integer).                                                               |
| `APP_SECRET_ENCRYPTION_KEY` | No                | Falls back to `JWT_SECRET`     | Optional dedicated key used for AES-256-GCM encryption of registered client app secrets at rest.                           |
| `SSO_UI_URL`                | No                | `http://localhost:5173`        | Base URL of the SSO UI where `GET /sso/authorize` redirects users (`/#/sso/login`).                                        |
| `SSO_CODE_TTL_SECONDS`      | No                | `300`                          | Lifetime of single-use SSO authorization codes in seconds (must be a positive integer).                                    |
| `SSO_COOKIE_NAME`           | No                | `sso_session`                  | Name of the `HttpOnly` SSO session cookie set on login/sign-up.                                                            |
| `SSO_COOKIE_PATH`           | No                | `/`                            | `Path` attribute for the SSO session cookie.                                                                               |
| `SSO_COOKIE_DOMAIN`         | No                | Unset (host-only)              | Optional `Domain` attribute for sharing the SSO session cookie across subdomains in production.                            |
| `SSO_COOKIE_SAMESITE`       | No                | `lax`                          | `SameSite` attribute (`lax`, `strict`, or `none`). `none` requires `SSO_COOKIE_SECURE=true`.                               |
| `SSO_COOKIE_SECURE`         | No                | `true` in `production`, `false` otherwise | Sets the `Secure` attribute on the SSO session cookie (HTTPS only).                                             |
| `DATABASE_URL`              | No                | `./database/app.db`            | Path to the SQLite database file (also supports `file:` prefix).                                                           |
| `LOGO_UPLOAD_DIR`           | No                | `./uploads/logos`              | Directory on the server where uploaded app logo images are stored (served publicly at `/app-logos/:filename`).             |
| `NODE_ENV`                  | No                | Set to `development` by `dev`  | Controls logging (`pino-pretty` in development) and enforces `JWT_SECRET` / encryption key in `production`.                |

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
| `bun run db:seed`     | Seed a `superadmin` user (idempotent; supports `SUPERADMIN_NAME`, `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`) |

### `ui/`

| Command           | Description                                                     |
| ----------------- | --------------------------------------------------------------- |
| `bun run dev`     | Start Vite dev server on port `5173`                            |
| `bun run build`   | Type-check (`tsc -b`) and build production bundle to `ui/dist/` |
| `bun run preview` | Preview the built bundle locally                                |

## API Routes & Access Control

| Prefix           | Required Roles                | Purpose                                                                          |
| ---------------- | ----------------------------- | -------------------------------------------------------------------------------- |
| `GET /`          | Public                        | Root health check                                                                |
| `GET /docs`      | Public                        | Swagger UI documentation                                                         |
| `/auth`          | Public                        | `POST /auth/sign-up`, `POST /auth/login`, `POST /auth/logout` (SSO Console authentication + session cookie) |
| `/sso`           | Public                        | Client SSO flow: `/authorize`, `/client`, `/login`, `/sign-up`, `/logout`, and `/token` |
| `/app-registers` | `superadmin`, `admin`, `user` | Manage registered client apps and rotate secrets                                 |
| `/users`         | `superadmin`, `admin`         | List, search, create, update, and delete users                                   |
| `/roles`         | `superadmin`                  | List, assign, update, and delete user roles                                      |

All protected routes accept either an `Authorization: Bearer <token>` header or the `HttpOnly` `sso_session` cookie set on login/sign-up.

New accounts created via `POST /auth/sign-up` (or `POST /sso/sign-up`) are automatically assigned the **`user`** role. To access `/users` or `/roles` on a fresh database, promote a user's row in the `roles` table (using SQLite/Drizzle tooling) to `admin` or `superadmin`, then log in again to get a token with the updated role.

## Integrating a Client Application with SSO

This service implements an authorization-code SSO flow where the client backend signs its token-exchange request with an HS256 JWT using its `appSecret`, and the SSO server returns an access token signed with the same `appSecret`.

### How the Flow Works

```mermaid
sequenceDiagram
    participant User as User / Browser
    participant ClientUI as Client App (Frontend)
    participant ClientAPI as Client App (Backend)
    participant SSOUI as SSO UI (:5173)
    participant SSOAPI as SSO API (:4000)

    User->>ClientUI: Click "Sign in with SSO"
    ClientUI->>SSOAPI: GET /sso/authorize?clientId=<APP_ID>&state=<STATE>
    SSOAPI-->>User: 302 -> SSO UI /#/sso/login?clientId=<APP_ID>&state=<STATE>
    User->>SSOUI: Sign in (or switch to /#/sso/signup)
    SSOUI->>SSOAPI: POST /sso/login (or /sso/sign-up)
    SSOAPI-->>ClientUI: Redirect to redirectUrl?code=<CODE>&state=<STATE>
    ClientUI->>ClientAPI: Send { code, state } to client backend
    ClientAPI->>ClientAPI: Sign HS256 JWT { code } using appSecret
    ClientAPI->>SSOAPI: POST /sso/token?client=<APP_ID> { token }
    SSOAPI->>SSOAPI: Load appSecret, verify JWT, validate & consume code
    SSOAPI-->>ClientAPI: 200 { accessToken, tokenType, expiresIn, user }
    ClientAPI-->>User: Create client session / return access token
```

### 1. Register Your Client Application

You can register a client app from the **SSO Console UI** or directly via the **API**.

#### Option A: Via the SSO Console UI

1. Start the API and UI and open http://localhost:5173.
2. Sign in (or sign up) to the SSO Console.
3. Open **Apps** and click **Register app**.
4. Fill in the form:
   - **Application name** (required, 2–255 chars): Display name shown to users on the SSO login/sign-up pages (e.g., `Marketing Portal`).
   - **Redirect URL** (required, valid URI, must be unique): Callback URL in your client app where users are redirected with `?code=...&state=...` after authentication (e.g., `http://localhost:3000/auth/callback`).
   - **Webhook URL (optional)** (valid URI, must be unique): Optional webhook endpoint URL.
5. Submit the form and **copy both credentials immediately**:
   - **`appId`** (UUID) — Public identifier sent as `clientId` / `client`.
   - **`appSecret`** (64-char hex string) — **Shown only once.** Store it securely on your client app's backend (never in frontend code).

> If you lose or leak an `appSecret`, open **Apps** in the console and click **Rotate secret** (or call `POST /app-registers/:id/rotate-secret`). The old secret immediately stops working for token exchange.

#### Option B: Via the API

First obtain a Console JWT via `POST /auth/login` (or `POST /auth/sign-up`), then register your app:

```bash
curl -X POST http://localhost:4000/app-registers \
  -H "Authorization: Bearer <CONSOLE_JWT>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Marketing Portal",
    "redirectUrl": "http://localhost:3000/auth/callback",
    "webHookUrl": null
  }'
```

Example `201 Created` response:

```json
{
  "id": 1,
  "name": "Marketing Portal",
  "appId": "a1b2c3d4-e5f6-4789-abcd-0123456789ef",
  "redirectUrl": "http://localhost:3000/auth/callback",
  "appSecret": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "webHookUrl": null,
  "createdAt": "2026-12-21 10:00:00"
}
```

### 2. Configure Your Client App Environment

Store the credentials in your client backend's environment variables:

```env
SSO_API_URL=http://localhost:4000
SSO_APP_ID=a1b2c3d4-e5f6-4789-abcd-0123456789ef
SSO_APP_SECRET=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08
```

### 3. Redirect the User to SSO Login (Client Frontend / Backend)

When a user clicks **"Sign in with SSO"**, generate a random `state` string (save it in the user's browser session/cookie to protect against CSRF) and redirect the browser to `/sso/authorize`:

```ts
// Browser or backend redirect handler
const state = crypto.randomUUID();
sessionStorage.setItem("sso_state", state); // or store in an HttpOnly cookie

const authorizeUrl = new URL("http://localhost:4000/sso/authorize");
authorizeUrl.searchParams.set("clientId", process.env.SSO_APP_ID!);
authorizeUrl.searchParams.set("state", state);

// Redirect user to the SSO login screen
window.location.assign(authorizeUrl.toString());
```

`GET /sso/authorize` validates `clientId` and redirects the user to:

```text
<SSO_UI_URL>/#/sso/login?clientId=<APP_ID>&state=<STATE>
```

From that dedicated SSO page, users can either **sign in** (`#/sso/login`) or switch to **create an account** (`#/sso/signup`). Both preserve `clientId` and `state`.

> You can also link users directly to `<SSO_UI_URL>/#/sso/signup?clientId=<APP_ID>&state=<STATE>` if your button is "Sign up with SSO".

### 4. Handle the Callback in Your Client App

After successful login or sign-up, the SSO server redirects the user back to your registered `redirectUrl` with `code` and (if provided) `state`:

```text
http://localhost:3000/auth/callback?code=<ONE_TIME_CODE>&state=<STATE>
```

Verify that `state` matches what you stored, then send `code` to **your own client backend** (never call `/sso/token` from the browser, because `appSecret` must stay on the server):

```ts
// Client frontend callback page (/auth/callback)
const params = new URLSearchParams(window.location.search);
const code = params.get("code");
const returnedState = params.get("state");
const expectedState = sessionStorage.getItem("sso_state");
sessionStorage.removeItem("sso_state");

if (!code) {
  throw new Error("Missing authorization code");
}
if (!expectedState || returnedState !== expectedState) {
  throw new Error("Invalid SSO state parameter");
}

// Forward the code to your client backend
const res = await fetch("/api/auth/sso-callback", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ code }),
});
const session = await res.json();
```

### 5. Exchange the Code for an Access Token (Client Backend)

Your client backend must:

1. Generate a short-lived **HS256 JWT** containing `{ code }` signed with your `appSecret`.
2. Send a server-to-server `POST` request to `/sso/token?client=<APP_ID>` with `{ "token": "<SIGNED_JWT>" }`.

The SSO server looks up your `appSecret` using the `client` query param, verifies and decodes your JWT with that secret, validates and deletes the single-use `code` from memory, loads the user from the database, and returns a new `accessToken` JWT signed with the same `appSecret`.

#### Example (Node.js / TypeScript using `jsonwebtoken`)

Install `jsonwebtoken` in your client backend (`npm install jsonwebtoken @types/jsonwebtoken` or `bun add jsonwebtoken @types/jsonwebtoken`):

```ts
import jwt from "jsonwebtoken";

const SSO_API_URL = process.env.SSO_API_URL!; // e.g. http://localhost:4000
const SSO_APP_ID = process.env.SSO_APP_ID!;
const SSO_APP_SECRET = process.env.SSO_APP_SECRET!;

export interface SsoUser {
  id: number;
  name: string;
  email: string;
  profilePicture: string | null;
  roles: ("superadmin" | "admin" | "user")[];
  createdAt: string;
}

export interface SsoTokenResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: SsoUser;
}

export async function exchangeSsoCode(code: string): Promise<SsoTokenResponse> {
  // 1. Sign a short-lived HS256 JWT containing the authorization code
  const clientToken = jwt.sign({ code }, SSO_APP_SECRET, {
    algorithm: "HS256",
    expiresIn: 60, // 60 seconds is plenty for a server-to-server call
  });

  // 2. Call POST /sso/token?client=<APP_ID>
  const url = new URL("/sso/token", SSO_API_URL);
  url.searchParams.set("client", SSO_APP_ID);

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: clientToken }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: "SSO exchange failed" }));
    throw new Error(err.message || `SSO exchange failed (${response.status})`);
  }

  return response.json();
}
```

#### Example (Zero-dependency Node.js `node:crypto`)

If you prefer not to install a JWT library on your client server:

```ts
import { createHmac } from "node:crypto";

function signHs256Jwt(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSeconds = 60,
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }),
  ).toString("base64url");
  const signingInput = `${header}.${body}`;
  const signature = createHmac("sha256", secret)
    .update(signingInput, "utf8")
    .digest("base64url");
  return `${signingInput}.${signature}`;
}
```

#### Example `200 OK` Response from `POST /sso/token`

```json
{
  "accessToken": "<HS256 JWT signed with your appSecret>",
  "tokenType": "Bearer",
  "expiresIn": 3600,
  "user": {
    "id": 2,
    "name": "Jane Doe",
    "email": "jane@example.com",
    "profilePicture": null,
    "roles": ["user"],
    "createdAt": "2026-12-21 10:05:12"
  }
}
```

### 6. Verify the Returned `accessToken` in Your Client App

You can verify the returned `accessToken` on your client backend using the same `SSO_APP_SECRET` (with `algorithms: ["HS256"]`):

```ts
import jwt from "jsonwebtoken";

interface SsoAccessTokenPayload {
  sub: string;      // user ID as string
  email: string;
  name: string;
  roles: string[];
  clientId: string; // matches your SSO_APP_ID
  iat: number;
  exp: number;
}

export function verifySsoAccessToken(accessToken: string): SsoAccessTokenPayload {
  const payload = jwt.verify(accessToken, process.env.SSO_APP_SECRET!, {
    algorithms: ["HS256"],
  }) as SsoAccessTokenPayload;

  if (payload.clientId !== process.env.SSO_APP_ID) {
    throw new Error("Token clientId mismatch");
  }

  return payload;
}
```

### SSO Endpoint Reference

| Method & Path       | Auth   | Purpose                                                                                                                            |
| ------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `GET /sso/authorize` | Public | Query: `clientId` (required), `state` (optional), `prompt=login` (optional). If a valid `sso_session` cookie exists (and `prompt` is not `login`), redirects (`302`) directly to `redirectUrl?code=...&state=...`; otherwise redirects to `<SSO_UI_URL>/#/sso/login?clientId=...&state=...`. |
| `GET /sso/client`   | Public | Query: `clientId` (required). Returns `{ appId, name }` for rendering the SSO login/sign-up pages.                                 |
| `POST /sso/login`   | Public | Body: `{ clientId, email, password, state? }` (JSON or form-urlencoded). Sets the `HttpOnly` `sso_session` cookie, issues a code, and redirects (`302`) or returns `200 { redirectUrl }` when `Accept: application/json`. |
| `POST /sso/sign-up` | Public | Body: `{ clientId, name, email, password, state? }`. Creates a `user` account, sets the `HttpOnly` `sso_session` cookie, issues a code, and redirects (`302`) or returns `200 { redirectUrl }` when `Accept: application/json`. |
| `POST /sso/logout`  | Public | Clears the `HttpOnly` `sso_session` cookie and returns `200 { message }`.                                                          |
| `POST /sso/token`   | JWT    | Query: `client` (`appId`, required). Body: `{ token }` (HS256 JWT containing `{ code }` signed with `appSecret`). Returns `{ accessToken, tokenType, expiresIn, user }`. |

### Common Token Exchange Errors

| Status | Meaning                                                                                        |
| ------ | ---------------------------------------------------------------------------------------------- |
| `400`  | Missing/invalid `client` query param or `token` body field.                                    |
| `401`  | Invalid/expired JWT signature, missing `code` claim, expired/reused code, or code owned by another client. |
| `404`  | Client app (`client`) not found, or user no longer exists.                                     |
| `409`  | Stored app secret uses a legacy one-way hash — rotate the app secret in the console and update your client env. |

### Security Checklist

- **Keep `appSecret` server-side only** — never expose it in browser bundles, mobile apps, or public repos.
- **Always validate `state`** on the callback URL to prevent CSRF/login-swap attacks.
- **Use short expirations** (e.g., `60` seconds) for the client JWT sent to `/sso/token`.
- **Use HTTPS in production** for all redirect URLs, SSO endpoints, and client-to-SSO requests.
- **Codes are single-use** and expire after `SSO_CODE_TTL_SECONDS` (default 5 minutes); codes are currently stored **in memory**, so restarting the SSO API invalidates pending codes.

## Troubleshooting

- **Logged out every time the API restarts in dev:** Set a fixed `JWT_SECRET` when running `bun run dev`.
- **`JWT_SECRET environment variable must be set in production`:** Export `JWT_SECRET` when `NODE_ENV=production`.
- **`bun run db:migrate` does nothing or fails on a fresh clone:** `api/drizzle/` is gitignored; run `bun run db:generate` before `bun run db:migrate`.
- **UI requests fail with proxy/connection errors:** Confirm the API is running on `http://localhost:4000` before using `http://localhost:5173`.
- **`better-sqlite3` install or runtime error:** Ensure Node.js and Bun are up to date, and try reinstalling in `api/` after installing native build tools (`python3`, `make`, `g++`).

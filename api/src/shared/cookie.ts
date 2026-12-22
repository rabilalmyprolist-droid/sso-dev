import type { FastifyReply, FastifyRequest } from "fastify";

const DEFAULT_COOKIE_NAME = "sso_session";
const DEFAULT_COOKIE_PATH = "/";
const COOKIE_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export type CookieSameSite = "Lax" | "Strict" | "None";

export interface SessionCookieConfig {
  name: string;
  path: string;
  domain?: string;
  sameSite: CookieSameSite;
  secure: boolean;
}

const parseBooleanEnv = (
  raw: string | undefined,
  envName: string,
): boolean | undefined => {
  if (raw === undefined || raw === "") return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  throw new Error(`${envName} must be "true" or "false"`);
};

const parseSameSiteEnv = (raw: string | undefined): CookieSameSite => {
  if (!raw || raw.trim() === "") return "Lax";
  const normalized = raw.trim().toLowerCase();
  if (normalized === "lax") return "Lax";
  if (normalized === "strict") return "Strict";
  if (normalized === "none") return "None";
  throw new Error('SSO_COOKIE_SAMESITE must be "lax", "strict", or "none"');
};

export const getSessionCookieName = (): string => {
  const name = process.env.SSO_COOKIE_NAME?.trim() || DEFAULT_COOKIE_NAME;
  if (!COOKIE_NAME_PATTERN.test(name)) {
    throw new Error("SSO_COOKIE_NAME contains invalid cookie name characters");
  }
  return name;
};

export const getSessionCookieConfig = (): SessionCookieConfig => {
  const name = getSessionCookieName();
  const path = process.env.SSO_COOKIE_PATH?.trim() || DEFAULT_COOKIE_PATH;
  const rawDomain = process.env.SSO_COOKIE_DOMAIN?.trim();
  const domain = rawDomain && rawDomain.length > 0 ? rawDomain : undefined;
  const sameSite = parseSameSiteEnv(process.env.SSO_COOKIE_SAMESITE);
  const explicitSecure = parseBooleanEnv(
    process.env.SSO_COOKIE_SECURE,
    "SSO_COOKIE_SECURE",
  );
  const secure = explicitSecure ?? process.env.NODE_ENV === "production";

  if (sameSite === "None" && !secure) {
    throw new Error(
      'SSO_COOKIE_SECURE must be "true" when SSO_COOKIE_SAMESITE is "none"',
    );
  }

  return {
    name,
    path,
    domain,
    sameSite,
    secure,
  };
};

export const parseCookies = (
  cookieHeader: string | string[] | undefined,
): Record<string, string> => {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;

  const headers = Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader];
  for (const header of headers) {
    for (const part of header.split(";")) {
      const separatorIndex = part.indexOf("=");
      if (separatorIndex === -1) continue;

      const rawName = part.slice(0, separatorIndex).trim();
      if (!rawName) continue;

      const rawValue = part.slice(separatorIndex + 1).trim();
      try {
        cookies[rawName] = decodeURIComponent(rawValue);
      } catch {
        cookies[rawName] = rawValue;
      }
    }
  }

  return cookies;
};

export const getSessionCookie = (
  request: FastifyRequest,
): string | undefined => {
  const cookies = parseCookies(request.headers.cookie);
  const value = cookies[getSessionCookieName()];
  return value && value.length > 0 ? value : undefined;
};

const serializeCookie = (
  value: string,
  config: SessionCookieConfig,
  options: { maxAge: number; expires?: Date },
): string => {
  const parts = [
    `${config.name}=${encodeURIComponent(value)}`,
    `Path=${config.path}`,
    `Max-Age=${options.maxAge}`,
    "HttpOnly",
    `SameSite=${config.sameSite}`,
  ];

  if (options.expires) {
    parts.push(`Expires=${options.expires.toUTCString()}`);
  }
  if (config.domain) {
    parts.push(`Domain=${config.domain}`);
  }
  if (config.secure) {
    parts.push("Secure");
  }

  return parts.join("; ");
};

const appendSetCookieHeader = (
  reply: FastifyReply,
  cookieValue: string,
): void => {
  const existing = reply.getHeader("set-cookie");
  if (!existing) {
    reply.header("Set-Cookie", cookieValue);
    return;
  }

  if (Array.isArray(existing)) {
    reply.header("Set-Cookie", [...existing, cookieValue]);
    return;
  }

  reply.header("Set-Cookie", [String(existing), cookieValue]);
};

export const setSessionCookie = (
  reply: FastifyReply,
  token: string,
  maxAgeSeconds: number,
): void => {
  const config = getSessionCookieConfig();
  const expires = new Date(Date.now() + maxAgeSeconds * 1000);
  appendSetCookieHeader(
    reply,
    serializeCookie(token, config, { maxAge: maxAgeSeconds, expires }),
  );
};

export const clearSessionCookie = (reply: FastifyReply): void => {
  const config = getSessionCookieConfig();
  appendSetCookieHeader(
    reply,
    serializeCookie("", config, { maxAge: 0, expires: new Date(0) }),
  );
};

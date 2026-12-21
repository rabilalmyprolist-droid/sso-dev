import { createHmac, timingSafeEqual } from "node:crypto";

export type ClientJwtErrorCode =
  | "invalid_format"
  | "unsupported_algorithm"
  | "invalid_signature"
  | "token_expired"
  | "token_not_active";

export class ClientJwtError extends Error {
  code: ClientJwtErrorCode;

  constructor(code: ClientJwtErrorCode, message: string) {
    super(message);
    this.name = "ClientJwtError";
    this.code = code;
  }
}

const base64UrlEncode = (input: string | Buffer): string =>
  Buffer.from(input).toString("base64url");

const base64UrlDecodeJson = (segment: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(
    Buffer.from(segment, "base64url").toString("utf8"),
  );
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ClientJwtError("invalid_format", "Invalid JWT segment");
  }
  return parsed as Record<string, unknown>;
};

const computeHs256Signature = (data: string, secret: string): Buffer =>
  createHmac("sha256", secret).update(data, "utf8").digest();

export const decodeJwtPayloadUnsafe = (
  token: string,
): Record<string, unknown> | null => {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null;
  }

  try {
    return base64UrlDecodeJson(parts[1]);
  } catch {
    return null;
  }
};

export const verifyHs256Jwt = (
  token: string,
  secret: string,
): Record<string, unknown> => {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new ClientJwtError("invalid_format", "Malformed JWT");
  }

  const [headerB64, payloadB64, signatureB64] = parts;

  let header: Record<string, unknown>;
  try {
    header = base64UrlDecodeJson(headerB64);
  } catch {
    throw new ClientJwtError("invalid_format", "Invalid JWT header");
  }

  if (header.alg !== "HS256") {
    throw new ClientJwtError(
      "unsupported_algorithm",
      "Only HS256 JWT tokens are supported",
    );
  }

  const expectedSig = computeHs256Signature(
    `${headerB64}.${payloadB64}`,
    secret,
  );
  const actualSig = Buffer.from(signatureB64, "base64url");

  if (
    actualSig.length !== expectedSig.length ||
    !timingSafeEqual(actualSig, expectedSig)
  ) {
    throw new ClientJwtError("invalid_signature", "Invalid JWT signature");
  }

  let payload: Record<string, unknown>;
  try {
    payload = base64UrlDecodeJson(payloadB64);
  } catch {
    throw new ClientJwtError("invalid_format", "Invalid JWT payload");
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp !== undefined) {
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
      throw new ClientJwtError("invalid_format", "Invalid JWT exp claim");
    }
    if (payload.exp <= now) {
      throw new ClientJwtError("token_expired", "JWT has expired");
    }
  }

  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf)) {
      throw new ClientJwtError("invalid_format", "Invalid JWT nbf claim");
    }
    if (payload.nbf > now) {
      throw new ClientJwtError("token_not_active", "JWT is not active yet");
    }
  }

  return payload;
};

export const signHs256Jwt = (
  payload: Record<string, unknown>,
  secret: string,
  expiresInSeconds: number,
): string => {
  const now = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadB64 = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + expiresInSeconds,
    }),
  );
  const signingInput = `${headerB64}.${payloadB64}`;
  const signatureB64 = base64UrlEncode(
    computeHs256Signature(signingInput, secret),
  );
  return `${signingInput}.${signatureB64}`;
};

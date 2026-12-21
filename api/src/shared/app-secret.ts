import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const ENCRYPTED_PREFIX = "enc:v1:";
const IV_BYTES = 12;
const LEGACY_SCRYPT_PATTERN = /^[0-9a-f]{32}:[0-9a-f]{128}$/i;

let warnedNoKey = false;

export class LegacyAppSecretError extends Error {
  constructor() {
    super(
      "App secret uses an outdated one-way hash and cannot be used for JWT signing. Please rotate the app secret.",
    );
    this.name = "LegacyAppSecretError";
  }
}

const getRawKeyMaterial = (): string | null => {
  const dedicatedKey = process.env.APP_SECRET_ENCRYPTION_KEY;
  if (dedicatedKey && dedicatedKey.length > 0) {
    return dedicatedKey;
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (jwtSecret && jwtSecret.length > 0) {
    return jwtSecret;
  }

  return null;
};

const getEncryptionKey = (): Buffer | null => {
  const rawKey = getRawKeyMaterial();
  if (!rawKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "APP_SECRET_ENCRYPTION_KEY or JWT_SECRET must be set in production",
      );
    }

    if (!warnedNoKey) {
      warnedNoKey = true;
      console.warn(
        "APP_SECRET_ENCRYPTION_KEY and JWT_SECRET are not set; storing app secrets unencrypted in development.",
      );
    }

    return null;
  }

  return createHash("sha256").update(rawKey, "utf8").digest();
};

export const encryptAppSecret = (plainSecret: string): string => {
  const key = getEncryptionKey();
  if (!key) {
    return plainSecret;
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plainSecret, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${ciphertext.toString("hex")}`;
};

export const decryptAppSecret = (storedSecret: string): string => {
  if (LEGACY_SCRYPT_PATTERN.test(storedSecret)) {
    throw new LegacyAppSecretError();
  }

  if (!storedSecret.startsWith(ENCRYPTED_PREFIX)) {
    return storedSecret;
  }

  const key = getEncryptionKey();
  if (!key) {
    throw new Error(
      "Cannot decrypt stored app secret without APP_SECRET_ENCRYPTION_KEY or JWT_SECRET",
    );
  }

  const parts = storedSecret.slice(ENCRYPTED_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted app secret format");
  }

  const [ivHex, authTagHex, ciphertextHex] = parts;
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
};

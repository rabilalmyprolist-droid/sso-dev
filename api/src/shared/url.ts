const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export class InvalidUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidUrlError";
  }
}

export const isSafeHttpUrl = (value: string): boolean => {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (parsed.protocol === "https:") {
    return true;
  }

  if (parsed.protocol === "http:") {
    if (process.env.NODE_ENV !== "production") {
      return true;
    }
    return LOOPBACK_HOSTS.has(parsed.hostname);
  }

  return false;
};

export const assertSafeHttpUrl = (value: string, fieldName: string): string => {
  if (!isSafeHttpUrl(value)) {
    const requirement =
      process.env.NODE_ENV === "production"
        ? "an https:// URL (or http:// on localhost)"
        : "an http:// or https:// URL";
    throw new InvalidUrlError(`${fieldName} must be ${requirement}`);
  }
  return value;
};

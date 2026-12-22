import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_APP_LOGO_BYTES = 512 * 1024;
export const MAX_APP_LOGO_DATA_URL_LENGTH = 720_000;
export const APP_LOGO_URL_PREFIX = "/app-logos";

const DATA_URL_PATTERN =
  /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/;
const STORED_FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|gif)$/i;

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

export class InvalidAppLogoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidAppLogoError";
  }
}

export const getLogoUploadDir = (): string =>
  path.resolve(
    process.env.LOGO_UPLOAD_DIR || path.join(process.cwd(), "uploads", "logos"),
  );

const resolveSafeLogoFilePath = (filename: string): string | null => {
  if (!STORED_FILENAME_PATTERN.test(filename)) return null;
  const uploadDir = getLogoUploadDir();
  const resolved = path.resolve(uploadDir, filename);
  if (!resolved.startsWith(`${uploadDir}${path.sep}`)) return null;
  return resolved;
};

const extractFilenameFromLogoPath = (
  logoPath: string | null | undefined,
): string | null => {
  if (!logoPath || !logoPath.startsWith(`${APP_LOGO_URL_PREFIX}/`)) {
    return null;
  }
  const filename = logoPath.slice(APP_LOGO_URL_PREFIX.length + 1);
  return STORED_FILENAME_PATTERN.test(filename) ? filename : null;
};

const matchesMagicBytes = (mimeType: string, bytes: Buffer): boolean => {
  switch (mimeType) {
    case "image/png":
      return (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case "image/jpeg":
      return (
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
      );
    case "image/gif":
      return (
        bytes.length >= 6 &&
        bytes.subarray(0, 6).toString("ascii").startsWith("GIF8") &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) &&
        bytes[5] === 0x61
      );
    case "image/webp":
      return (
        bytes.length >= 12 &&
        bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
        bytes.subarray(8, 12).toString("ascii") === "WEBP"
      );
    default:
      return false;
  }
};

const decodeAndValidateLogoDataUrl = (
  dataUrl: string,
): { mimeType: string; ext: string; bytes: Buffer } => {
  if (dataUrl.length > MAX_APP_LOGO_DATA_URL_LENGTH) {
    throw new InvalidAppLogoError("App logo must be 512 KB or smaller");
  }

  const match = DATA_URL_PATTERN.exec(dataUrl);
  if (!match) {
    throw new InvalidAppLogoError(
      "App logo must be a PNG, JPEG, WebP, or GIF image",
    );
  }

  const [, mimeType, base64Data] = match;
  if (base64Data.length % 4 !== 0) {
    throw new InvalidAppLogoError("App logo contains invalid base64 data");
  }

  const bytes = Buffer.from(base64Data, "base64");
  if (bytes.length === 0) {
    throw new InvalidAppLogoError("App logo image is empty");
  }
  if (bytes.length > MAX_APP_LOGO_BYTES) {
    throw new InvalidAppLogoError("App logo must be 512 KB or smaller");
  }
  if (!matchesMagicBytes(mimeType, bytes)) {
    throw new InvalidAppLogoError(
      "App logo file content does not match the image type",
    );
  }

  return { mimeType, ext: MIME_TO_EXT[mimeType], bytes };
};

export const saveAppLogoFile = async (dataUrl: string): Promise<string> => {
  const { ext, bytes } = decodeAndValidateLogoDataUrl(dataUrl.trim());
  const uploadDir = getLogoUploadDir();
  await mkdir(uploadDir, { recursive: true });

  const filename = `${randomUUID()}.${ext}`;
  const filePath = resolveSafeLogoFilePath(filename);
  if (!filePath) {
    throw new Error("Failed to resolve logo upload path");
  }

  await writeFile(filePath, bytes);
  return `${APP_LOGO_URL_PREFIX}/${filename}`;
};

export const readAppLogoFile = async (
  filename: string,
): Promise<{ contentType: string; bytes: Buffer } | null> => {
  const filePath = resolveSafeLogoFilePath(filename);
  if (!filePath) return null;

  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const contentType = EXT_TO_MIME[ext];
  if (!contentType) return null;

  try {
    const bytes = await readFile(filePath);
    return { contentType, bytes };
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return null;
    }
    throw error;
  }
};

export const deleteAppLogoFile = async (
  logoPath: string | null | undefined,
): Promise<void> => {
  const filename = extractFilenameFromLogoPath(logoPath);
  if (!filename) return;

  const filePath = resolveSafeLogoFilePath(filename);
  if (!filePath) return;

  try {
    await unlink(filePath);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }
    console.warn(`Failed to delete app logo file ${filename}:`, error);
  }
};

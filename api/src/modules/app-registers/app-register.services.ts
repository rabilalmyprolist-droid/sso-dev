import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import db from "../../../database/index.js";
import {
  AppRegister,
  NewAppRegister,
  appRegister,
} from "../../../database/schema.js";
import {
  decryptAppSecret,
  encryptAppSecret,
} from "../../shared/app-secret.js";
import {
  deleteAppLogoFile,
  saveAppLogoFile,
} from "../../shared/app-logo.js";
import { assertSafeHttpUrl } from "../../shared/url.js";

export type PublicAppRegister = Omit<AppRegister, "appSecret">;
export type CreateAppRegisterPayload = Pick<
  NewAppRegister,
  "name" | "redirectUrl" | "webHookUrl" | "logo"
>;
export type UpdateAppRegisterPayload = Partial<CreateAppRegisterPayload>;

const publicAppRegisterColumns = {
  id: appRegister.id,
  name: appRegister.name,
  appId: appRegister.appId,
  redirectUrl: appRegister.redirectUrl,
  webHookUrl: appRegister.webHookUrl,
  logo: appRegister.logo,
  createdBy: appRegister.createdBy,
  createdAt: appRegister.createdAt,
};

const generateAppId = (): string => randomUUID();
const generateAppSecret = (): string => randomBytes(32).toString("hex");

const buildIdOwnerWhere = (id: number, createdBy?: number) =>
  createdBy === undefined
    ? eq(appRegister.id, id)
    : and(eq(appRegister.id, id), eq(appRegister.createdBy, createdBy));

export const appRegisterServices = {
  create: async (
    payload: CreateAppRegisterPayload,
    createdBy: number,
  ): Promise<AppRegister> => {
    const redirectUrl = assertSafeHttpUrl(payload.redirectUrl, "redirectUrl");
    const webHookUrl =
      payload.webHookUrl !== undefined && payload.webHookUrl !== null
        ? assertSafeHttpUrl(payload.webHookUrl, "webHookUrl")
        : null;

    const savedLogoPath =
      typeof payload.logo === "string" && payload.logo.trim() !== ""
        ? await saveAppLogoFile(payload.logo)
        : null;
    const appId = generateAppId();
    const appSecret = generateAppSecret();
    const storedSecret = encryptAppSecret(appSecret);

    try {
      const [createdApp] = await db
        .insert(appRegister)
        .values({
          name: payload.name,
          redirectUrl,
          webHookUrl,
          logo: savedLogoPath,
          createdBy,
          appId,
          appSecret: storedSecret,
        })
        .returning(publicAppRegisterColumns);

      return { ...createdApp, appSecret };
    } catch (error) {
      if (savedLogoPath) {
        await deleteAppLogoFile(savedLogoPath);
      }
      throw error;
    }
  },

  list: async ({
    limit = 50,
    offset = 0,
    createdBy,
  }: {
    limit?: number;
    offset?: number;
    createdBy?: number;
  } = {}): Promise<PublicAppRegister[]> => {
    const query = db
      .select(publicAppRegisterColumns)
      .from(appRegister)
      .$dynamic();

    if (createdBy !== undefined) {
      query.where(eq(appRegister.createdBy, createdBy));
    }

    return query.orderBy(asc(appRegister.id)).limit(limit).offset(offset);
  },

  getById: async (
    id: number,
    createdBy?: number,
  ): Promise<PublicAppRegister | null> => {
    const [app] = await db
      .select(publicAppRegisterColumns)
      .from(appRegister)
      .where(buildIdOwnerWhere(id, createdBy));
    return app ?? null;
  },

  getByAppId: async (appId: string): Promise<PublicAppRegister | null> => {
    const [app] = await db
      .select(publicAppRegisterColumns)
      .from(appRegister)
      .where(eq(appRegister.appId, appId));
    return app ?? null;
  },

  getByAppIdWithSecret: async (appId: string): Promise<AppRegister | null> => {
    const [app] = await db
      .select()
      .from(appRegister)
      .where(eq(appRegister.appId, appId));
    if (!app) return null;
    return {
      ...app,
      appSecret: decryptAppSecret(app.appSecret),
    };
  },

  update: async (
    id: number,
    payload: UpdateAppRegisterPayload,
    createdBy?: number,
  ): Promise<PublicAppRegister | null> => {
    const updates: UpdateAppRegisterPayload = {};
    if (payload.name !== undefined) updates.name = payload.name;
    if (payload.redirectUrl !== undefined) {
      updates.redirectUrl = assertSafeHttpUrl(
        payload.redirectUrl,
        "redirectUrl",
      );
    }
    if (payload.webHookUrl !== undefined) {
      updates.webHookUrl =
        payload.webHookUrl === null
          ? null
          : assertSafeHttpUrl(payload.webHookUrl, "webHookUrl");
    }

    let previousLogoPath: string | null = null;
    let newLogoPath: string | null = null;
    const nextLogo = payload.logo;
    const isChangingLogo = nextLogo !== undefined;

    if (nextLogo !== undefined) {
      // Check existence & ownership before writing any uploaded logo to disk
      const [existing] = await db
        .select({ id: appRegister.id, logo: appRegister.logo })
        .from(appRegister)
        .where(buildIdOwnerWhere(id, createdBy));
      if (!existing) return null;

      previousLogoPath = existing.logo;
      if (nextLogo === null || nextLogo.trim() === "") {
        updates.logo = null;
      } else if (nextLogo === previousLogoPath) {
        updates.logo = previousLogoPath;
      } else {
        newLogoPath = await saveAppLogoFile(nextLogo);
        updates.logo = newLogoPath;
      }
    }

    let updatedApp: PublicAppRegister | undefined;
    try {
      [updatedApp] = await db
        .update(appRegister)
        .set(updates)
        .where(buildIdOwnerWhere(id, createdBy))
        .returning(publicAppRegisterColumns);
    } catch (error) {
      if (newLogoPath) {
        await deleteAppLogoFile(newLogoPath);
      }
      throw error;
    }

    if (!updatedApp) {
      if (newLogoPath) {
        await deleteAppLogoFile(newLogoPath);
      }
      return null;
    }

    if (
      isChangingLogo &&
      previousLogoPath &&
      previousLogoPath !== updatedApp.logo
    ) {
      await deleteAppLogoFile(previousLogoPath);
    }

    return updatedApp;
  },

  rotateSecret: async (
    id: number,
    createdBy?: number,
  ): Promise<AppRegister | null> => {
    const appSecret = generateAppSecret();
    const storedSecret = encryptAppSecret(appSecret);

    const [updatedApp] = await db
      .update(appRegister)
      .set({ appSecret: storedSecret })
      .where(buildIdOwnerWhere(id, createdBy))
      .returning(publicAppRegisterColumns);

    if (!updatedApp) return null;
    return { ...updatedApp, appSecret };
  },

  remove: async (id: number, createdBy?: number): Promise<boolean> => {
    const [deletedApp] = await db
      .delete(appRegister)
      .where(buildIdOwnerWhere(id, createdBy))
      .returning({ id: appRegister.id, logo: appRegister.logo });
    if (!deletedApp) return false;
    if (deletedApp.logo) {
      await deleteAppLogoFile(deletedApp.logo);
    }
    return true;
  },
};

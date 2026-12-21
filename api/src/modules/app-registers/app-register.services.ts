import { randomBytes, randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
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

export type PublicAppRegister = Omit<AppRegister, "appSecret">;
export type CreateAppRegisterPayload = Pick<
  NewAppRegister,
  "name" | "redirectUrl" | "webHookUrl"
>;
export type UpdateAppRegisterPayload = Partial<CreateAppRegisterPayload>;

const publicAppRegisterColumns = {
  id: appRegister.id,
  name: appRegister.name,
  appId: appRegister.appId,
  redirectUrl: appRegister.redirectUrl,
  webHookUrl: appRegister.webHookUrl,
  createdAt: appRegister.createdAt,
};

const generateAppId = (): string => randomUUID();
const generateAppSecret = (): string => randomBytes(32).toString("hex");

export const appRegisterServices = {
  create: async (payload: CreateAppRegisterPayload): Promise<AppRegister> => {
    const appId = generateAppId();
    const appSecret = generateAppSecret();
    const storedSecret = encryptAppSecret(appSecret);

    const [createdApp] = await db
      .insert(appRegister)
      .values({
        name: payload.name,
        redirectUrl: payload.redirectUrl,
        webHookUrl: payload.webHookUrl ?? null,
        appId,
        appSecret: storedSecret,
      })
      .returning(publicAppRegisterColumns);

    return { ...createdApp, appSecret };
  },

  list: async ({
    limit = 50,
    offset = 0,
  }: { limit?: number; offset?: number } = {}): Promise<PublicAppRegister[]> => {
    return db
      .select(publicAppRegisterColumns)
      .from(appRegister)
      .orderBy(asc(appRegister.id))
      .limit(limit)
      .offset(offset);
  },

  getById: async (id: number): Promise<PublicAppRegister | null> => {
    const [app] = await db
      .select(publicAppRegisterColumns)
      .from(appRegister)
      .where(eq(appRegister.id, id));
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
  ): Promise<PublicAppRegister | null> => {
    const updates: UpdateAppRegisterPayload = {};
    if (payload.name !== undefined) updates.name = payload.name;
    if (payload.redirectUrl !== undefined) {
      updates.redirectUrl = payload.redirectUrl;
    }
    if (payload.webHookUrl !== undefined) {
      updates.webHookUrl = payload.webHookUrl;
    }

    const [updatedApp] = await db
      .update(appRegister)
      .set(updates)
      .where(eq(appRegister.id, id))
      .returning(publicAppRegisterColumns);
    return updatedApp ?? null;
  },

  rotateSecret: async (id: number): Promise<AppRegister | null> => {
    const appSecret = generateAppSecret();
    const storedSecret = encryptAppSecret(appSecret);

    const [updatedApp] = await db
      .update(appRegister)
      .set({ appSecret: storedSecret })
      .where(eq(appRegister.id, id))
      .returning(publicAppRegisterColumns);

    if (!updatedApp) return null;
    return { ...updatedApp, appSecret };
  },

  remove: async (id: number): Promise<boolean> => {
    const [deletedApp] = await db
      .delete(appRegister)
      .where(eq(appRegister.id, id))
      .returning({ id: appRegister.id });
    return Boolean(deletedApp);
  },
};

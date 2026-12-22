import type {
  AppRegister,
  AppRegisterWithSecret,
  AuthResponse,
  AuthSessionResponse,
  PublicUser,
  RoleRecord,
  SsoClientInfo,
  SsoRedirectResponse,
  UserRole,
} from "../types";

const API_BASE = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

export const resolveLogoUrl = (
  logo: string | null | undefined,
): string | null => {
  if (!logo) return null;
  if (
    logo.startsWith("data:") ||
    logo.startsWith("http://") ||
    logo.startsWith("https://")
  ) {
    return logo;
  }
  return `${API_BASE}${logo.startsWith("/") ? "" : "/"}${logo}`;
};

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

let tokenGetter: () => string | null = () => null;
let unauthorizedHandler: (() => void) | null = null;

export const configureApiClient = (options: {
  getToken: () => string | null;
  onUnauthorized: () => void;
}) => {
  tokenGetter = options.getToken;
  unauthorizedHandler = options.onUnauthorized;
};

async function request<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  const { skipAuth = false, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (rest.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (!skipAuth) {
    const token = tokenGetter();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers,
    credentials: "include",
  });

  if (response.status === 401 && !skipAuth && unauthorizedHandler) {
    unauthorizedHandler();
  }

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "message" in data &&
      typeof (data as { message: unknown }).message === "string"
        ? (data as { message: string }).message
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export const authApi = {
  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuth: true,
    }),

  signUp: (payload: {
    name: string;
    email: string;
    password: string;
    profilePicture?: string | null;
  }) =>
    request<AuthResponse>("/auth/sign-up", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuth: true,
    }),

  me: (options?: { skipAuth?: boolean }) =>
    request<AuthSessionResponse>("/auth/me", {
      skipAuth: options?.skipAuth ?? false,
    }),

  logout: () =>
    request<{ message: string }>("/auth/logout", {
      method: "POST",
      skipAuth: true,
    }),
};

export const ssoApi = {
  getClient: (clientId: string) =>
    request<SsoClientInfo>(
      `/sso/client?clientId=${encodeURIComponent(clientId)}`,
      { skipAuth: true },
    ),

  login: (payload: {
    clientId: string;
    email: string;
    password: string;
    state?: string;
  }) =>
    request<SsoRedirectResponse>("/sso/login", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: JSON.stringify(payload),
      skipAuth: true,
    }),

  signUp: (payload: {
    clientId: string;
    name: string;
    email: string;
    password: string;
    state?: string;
  }) =>
    request<SsoRedirectResponse>("/sso/sign-up", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: JSON.stringify(payload),
      skipAuth: true,
    }),
};

export const appsApi = {
  list: (limit = 100, offset = 0) =>
    request<AppRegister[]>(`/app-registers?limit=${limit}&offset=${offset}`),

  create: (payload: {
    name: string;
    redirectUrl: string;
    webHookUrl?: string | null;
    logo?: string | null;
  }) =>
    request<AppRegisterWithSecret>("/app-registers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  update: (
    id: number,
    payload: {
      name?: string;
      redirectUrl?: string;
      webHookUrl?: string | null;
      logo?: string | null;
    },
  ) =>
    request<AppRegister>(`/app-registers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  rotateSecret: (id: number) =>
    request<AppRegisterWithSecret>(`/app-registers/${id}/rotate-secret`, {
      method: "POST",
    }),

  remove: (id: number) =>
    request<{ message: string }>(`/app-registers/${id}`, {
      method: "DELETE",
    }),
};

export const usersApi = {
  list: (limit = 100, offset = 0) =>
    request<PublicUser[]>(`/users?limit=${limit}&offset=${offset}`),

  search: (q: string, limit = 100, offset = 0) =>
    request<PublicUser[]>(
      `/users/search?q=${encodeURIComponent(q)}&limit=${limit}&offset=${offset}`,
    ),

  create: (payload: {
    name: string;
    email: string;
    password: string;
    profilePicture?: string | null;
  }) =>
    request<PublicUser>("/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  update: (
    id: number,
    payload: {
      name?: string;
      email?: string;
      profilePicture?: string | null;
      password?: string;
    },
  ) =>
    request<PublicUser>(`/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  remove: (id: number) =>
    request<{ message: string }>(`/users/${id}`, {
      method: "DELETE",
    }),
};

export const rolesApi = {
  list: (limit = 100, offset = 0) =>
    request<RoleRecord[]>(`/roles?limit=${limit}&offset=${offset}`),

  create: (payload: { userId: number; role: UserRole }) =>
    request<RoleRecord>("/roles", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  update: (id: number, payload: { userId?: number; role?: UserRole }) =>
    request<RoleRecord>(`/roles/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  remove: (id: number) =>
    request<{ message: string }>(`/roles/${id}`, {
      method: "DELETE",
    }),
};

export type UserRole = "superadmin" | "admin" | "user";

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  profilePicture: string | null;
  createdAt: string;
}

export interface AuthUser extends PublicUser {
  roles: UserRole[];
}

export interface AuthResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: AuthUser;
}

export interface AuthSessionResponse {
  expiresIn: number;
  user: AuthUser;
}

export interface AppRegister {
  id: number;
  name: string;
  appId: string;
  redirectUrl: string;
  webHookUrl: string | null;
  logo: string | null;
  createdBy: number;
  createdAt: string;
}

export interface AppRegisterWithSecret extends AppRegister {
  appSecret: string;
}

export interface RoleRecord {
  id: number;
  userId: number;
  role: UserRole;
  createdAt: string;
}

export type PageRoute = "overview" | "apps" | "users" | "roles";

export interface SsoClientInfo {
  appId: string;
  name: string;
  logo: string | null;
}

export interface SsoRedirectResponse {
  redirectUrl: string;
}

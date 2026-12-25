import { getJson, postJson, postVoid } from "./http";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  createdAtUtc: string;
  role: "admin" | "user";
}

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user: AuthUser | null;
  profileId: string;
}

export const authApi = {
  me: () => getJson<AuthMeResponse>("/api/auth/me"),
  register: (username: string, password: string, displayName?: string, importGuestData = true) =>
    postJson<AuthSessionResponse>("/api/auth/register", { username, password, displayName, importGuestData }),
  login: (username: string, password: string) =>
    postJson<AuthSessionResponse>("/api/auth/login", { username, password }),
  logout: () => postVoid("/api/auth/logout"),
};

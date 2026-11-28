import { request } from "./http";

export interface AccessToken {
  access_token: string;
  token_type: string;
  role: string;
  name: string;
}

export function login(username: string, password: string) {
  return request<AccessToken>("/auth/token", {
    method: "POST",
    body: { username, password },
  });
}

export const SESSION_EVENT = "pharma-session";
const TOKEN_KEY = "pharma_token";
const PROFILE_KEY = "pharma_profile";
const LAST_USER_KEY = "pharma_last_user";

export interface SessionProfile {
  username: string;
  name: string;
  role: string;
}

export function readToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function readProfile(): SessionProfile | null {
  const raw = localStorage.getItem(PROFILE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionProfile;
  } catch {
    return null;
  }
}

export function saveSession(token: string, profile: SessionProfile): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function readLastUsername(): string {
  return localStorage.getItem(LAST_USER_KEY) ?? "";
}

export function rememberUsername(username: string): void {
  localStorage.setItem(LAST_USER_KEY, username);
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(PROFILE_KEY);
  window.dispatchEvent(new Event(SESSION_EVENT));
}

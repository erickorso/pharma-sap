import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { login } from "../services/auth";
import {
  clearSession,
  readProfile,
  rememberUsername,
  saveSession,
  SESSION_EVENT,
  type SessionProfile,
} from "../services/session";

export function useAuth() {
  const [profile, setProfile] = useState<SessionProfile | null>(() => readProfile());

  useEffect(() => {
    const sync = () => setProfile(readProfile());
    window.addEventListener(SESSION_EVENT, sync);
    return () => window.removeEventListener(SESSION_EVENT, sync);
  }, []);

  const loginMutation = useMutation({
    mutationFn: (input: { username: string; password: string }) => login(input.username, input.password),
    onSuccess: (result, input) => {
      rememberUsername(input.username);
      saveSession(result.data.access_token, {
        username: input.username,
        name: result.data.name,
        role: result.data.role,
      });
    },
  });

  return { profile, loginMutation, logout: clearSession };
}

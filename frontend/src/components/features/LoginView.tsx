import { useState, type FormEvent } from "react";
import { useAuth } from "../../hooks/useAuth";
import { isApiError } from "../../services/http";
import { readLastUsername } from "../../services/session";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";

const fills = [
  { username: "operador@pharma.com", label: "Fill operator" },
  { username: "auditor@pharma.com", label: "Fill auditor" },
] as const;

export function LoginView() {
  const auth = useAuth();
  const [username, setUsername] = useState(readLastUsername);
  const [password, setPassword] = useState("");
  const problem = isApiError(auth.loginMutation.error) ? auth.loginMutation.error.problem : null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    auth.loginMutation.mutate({ username: username.trim(), password });
  }

  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-md">
        <Card title="Sign in" lede="The lab accounts share pharma123. The password is not stored. The bearer token is.">
          <form className="grid gap-3" onSubmit={onSubmit}>
            <Input
              label="Email"
              name="username"
              type="email"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
            <Input
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <Button type="submit" pending={auth.loginMutation.isPending}>
              Sign in
            </Button>
          </form>
          <div className="mt-4 flex flex-wrap gap-2">
            {fills.map((account) => (
              <Button
                key={account.username}
                tone="quiet"
                disabled={auth.loginMutation.isPending}
                onClick={() => {
                  setUsername(account.username);
                  setPassword("pharma123");
                }}
              >
                {account.label}
              </Button>
            ))}
          </div>
          {problem ? <p className="mt-4 text-danger">{problem.detail}</p> : null}
        </Card>
      </div>
    </div>
  );
}

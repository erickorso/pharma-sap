import { useState, type FormEvent } from "react";
import { useAuth } from "../../hooks/useAuth";
import { isApiError } from "../../services/http";
import { readLastUsername } from "../../services/session";
import { useLocale } from "../../i18n/LocaleProvider";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";
import { LanguageSwitch } from "../ui/LanguageSwitch";

const fills = [
  { username: "operador@pharma.com", labelKey: "fillOperator" },
  { username: "auditor@pharma.com", labelKey: "fillAuditor" },
] as const;

export function LoginView() {
  const auth = useAuth();
  const { t } = useLocale();
  const [username, setUsername] = useState(readLastUsername);
  const [password, setPassword] = useState("");
  const problem = isApiError(auth.loginMutation.error) ? auth.loginMutation.error.problem : null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    auth.loginMutation.mutate({ username: username.trim(), password });
  }

  return (
    <div className="relative grid min-h-screen place-items-center px-6">
      <div className="absolute right-6 top-6">
        <LanguageSwitch />
      </div>
      <div className="w-full max-w-md">
        <Card title={t("signIn")} lede={t("signInLede")}>
          <form className="grid gap-3" onSubmit={onSubmit}>
            <Input
              label={t("email")}
              name="username"
              type="email"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
            <Input
              label={t("password")}
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <Button type="submit" pending={auth.loginMutation.isPending}>
              {t("signIn")}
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
                {t(account.labelKey)}
              </Button>
            ))}
          </div>
          {problem ? (
            <p className="mt-4 text-danger" role="alert">
              {problem.detail}
            </p>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

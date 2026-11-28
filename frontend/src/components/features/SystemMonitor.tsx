import { useHealthCheck } from "../../hooks/useHealthCheck";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Progress } from "../ui/Progress";

const copy = {
  loading: { tone: "neutral", label: "Checking" },
  waking: { tone: "warn", label: "Waking" },
  up: { tone: "ok", label: "Operational" },
  down: { tone: "danger", label: "Unreachable" },
} as const;

export function SystemMonitor() {
  const health = useHealthCheck();
  const state = copy[health.phase];

  return (
    <Card title="Edge" lede="The page is static. This call is the only trip to Render.">
      <div className="flex items-center justify-between gap-3" aria-live="polite">
        {health.phase === "loading" ? (
          <div className="h-7 w-28 animate-pulse rounded-full bg-bg" />
        ) : (
          <Badge tone={state.tone}>{state.label}</Badge>
        )}
        <Button tone="quiet" onClick={() => void health.refetch()} disabled={health.phase === "loading"}>
          Check again
        </Button>
      </div>
      {health.phase === "waking" ? (
        <div className="mt-4">
          <Progress value={health.progress} label="Free tier is waking the container and Neon. The first call can take half a minute." />
        </div>
      ) : null}
      {health.phase === "down" ? (
        <p className="mt-4 text-danger">The API did not answer. On Render this is usually the cold start still opening, or the local gateway is stopped.</p>
      ) : null}
      {health.phase === "up" && health.correlationId ? (
        <p className="mt-4 font-mono text-[13px] text-muted">{health.correlationId}</p>
      ) : null}
      <p className="mt-4 text-[13px] text-muted">
        Local burst through Nginx and two APIs: 1,343 requests per second, one Postgres row. This screen does not replay that burst.
      </p>
    </Card>
  );
}

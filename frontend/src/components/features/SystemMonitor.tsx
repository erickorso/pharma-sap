import { useHealthCheck, type HealthPhase } from "../../hooks/useHealthCheck";
import { useWebVitals } from "../../hooks/useWebVitals";
import { useLocale } from "../../i18n/LocaleProvider";
import type { MessageKey } from "../../i18n/messages";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Progress } from "../ui/Progress";

const copy: Record<HealthPhase, { tone: "neutral" | "warn" | "ok" | "danger"; label: MessageKey }> = {
  loading: { tone: "neutral", label: "checking" },
  waking: { tone: "warn", label: "waking" },
  up: { tone: "ok", label: "operational" },
  down: { tone: "danger", label: "unreachable" },
};

export function SystemMonitor() {
  const health = useHealthCheck();
  const vitals = useWebVitals();
  const { t } = useLocale();
  const state = copy[health.phase];

  return (
    <Card title={t("edge")} lede={t("edgeLede")}>
      <div className="flex items-center justify-between gap-3" aria-live="polite">
        {health.phase === "loading" ? (
          <div className="h-7 w-28 animate-pulse rounded-full bg-bg" />
        ) : (
          <Badge tone={state.tone}>{t(state.label)}</Badge>
        )}
        <Button tone="quiet" onClick={() => void health.refetch()} disabled={health.phase === "loading"}>
          {t("checkAgain")}
        </Button>
      </div>
      {health.phase === "waking" ? (
        <div className="mt-4">
          <Progress value={health.progress} label={t("wakingDetail")} />
        </div>
      ) : null}
      {health.phase === "down" ? (
        <p className="mt-4 text-danger">{t("downDetail")}</p>
      ) : null}
      {health.phase === "up" && health.correlationId ? (
        <p className="mt-4 font-mono text-[13px] text-muted">
          {t("requestId")} <span className="select-all text-ink">{health.correlationId}</span>
        </p>
      ) : null}
      {vitals.lcp != null || vitals.cls != null || vitals.inp != null ? (
        <p className="mt-4 font-mono text-[13px] text-muted">
          {t("vitals")}
          {vitals.lcp != null ? ` LCP ${Math.round(vitals.lcp)} ms` : ""}
          {vitals.cls != null ? ` CLS ${vitals.cls.toFixed(3)}` : ""}
          {vitals.inp != null ? ` INP ${Math.round(vitals.inp)} ms` : ""}
        </p>
      ) : null}
      <p className="mt-4 text-[13px] text-muted">{t("burst")}</p>
    </Card>
  );
}

import type { KeyboardEvent } from "react";
import { useLocale } from "../../i18n/LocaleProvider";
import { usePipelineReplay } from "../../hooks/usePipelineReplay";
import type { StepId, TopologyMode, TraceStep } from "../../types/trace";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import type { MessageKey } from "../../i18n/messages";
import { kindSurface, PipelineNodeCard, type BoxKind } from "../ui/PipelineNodeCard";

function layer(id: StepId, topology: TopologyMode, spanish: boolean): { name: string; role: string; kind: BoxKind } {
  const local = topology === "local";
  const copy: Record<StepId, { name: string; role: string; kind: BoxKind }> = {
    client: { name: "Client", role: spanish ? "Navegador" : "Browser", kind: "client" },
    edge: local
      ? { name: "Nginx :80", role: spanish ? "Balanceo" : "Load balancer", kind: "edge" }
      : { name: "Cloudflare", role: spanish ? "Borde estático" : "Static edge", kind: "edge" },
    api: local
      ? { name: "API 1 / 2", role: spanish ? "Dos procesos" : "Two processes", kind: "api" }
      : { name: "Uvicorn", role: spanish ? "Un proceso" : "One process", kind: "api" },
    redis: local
      ? { name: "Redis", role: "Idempotency", kind: "data" }
      : { name: "Upstash", role: "Idempotency", kind: "data" },
    postgres: local
      ? { name: "Postgres 16", role: spanish ? "Mismo commit" : "Same commit", kind: "data" }
      : { name: "Neon", role: spanish ? "Mismo commit" : "Same commit", kind: "data" },
    worker: local
      ? { name: "Celery ×4", role: "Worker", kind: "worker" }
      : { name: "Celery ×2", role: "Worker", kind: "worker" },
    sap: { name: "WireMock", role: "SAP", kind: "external" },
    audit: { name: "audit_logs", role: spanish ? "Solo añade" : "Append only", kind: "audit" },
  };
  return copy[id];
}

const place: Record<StepId, string> = {
  client: "col-start-1 row-start-1",
  edge: "col-start-3 row-start-1",
  api: "col-start-5 row-start-1",
  redis: "col-start-7 row-start-1",
  postgres: "col-start-5 row-start-3",
  worker: "col-start-5 row-start-5",
  sap: "col-start-7 row-start-5",
  audit: "col-start-5 row-start-7",
};

const lanes: Array<{ key: MessageKey; at: string }> = [
  { key: "laneIn", at: "col-start-1 col-span-5 row-start-1" },
  { key: "laneFast", at: "col-start-7 row-start-1" },
  { key: "laneCommit", at: "col-start-5 row-start-3" },
  { key: "laneAfter", at: "col-start-5 col-span-3 row-start-5 row-span-3" },
];

const legend: Array<{ kind: BoxKind; key: MessageKey }> = [
  { kind: "client", key: "legendClient" },
  { kind: "edge", key: "legendEdge" },
  { kind: "api", key: "legendApi" },
  { kind: "data", key: "legendData" },
  { kind: "worker", key: "legendWorker" },
  { kind: "external", key: "legendSap" },
  { kind: "audit", key: "legendAudit" },
];

const links: Array<{ from: StepId; to: StepId; at: string; direction: "right" | "down" }> = [
  { from: "client", to: "edge", at: "col-start-2 row-start-1", direction: "right" },
  { from: "edge", to: "api", at: "col-start-4 row-start-1", direction: "right" },
  { from: "api", to: "redis", at: "col-start-6 row-start-1", direction: "right" },
  { from: "api", to: "postgres", at: "col-start-5 row-start-2", direction: "down" },
  { from: "postgres", to: "worker", at: "col-start-5 row-start-4", direction: "down" },
  { from: "worker", to: "sap", at: "col-start-6 row-start-5", direction: "right" },
  { from: "worker", to: "audit", at: "col-start-5 row-start-6", direction: "down" },
];

function FlowArrow({ direction, tone }: { direction: "right" | "down"; tone: string }) {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.25,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (direction === "down") {
    return (
      <svg viewBox="0 0 8 32" className={`h-8 w-2 ${tone}`} aria-hidden="true">
        <path d="M4 0 V26 M1.5 23.5 L4 28.5 L6.5 23.5" {...stroke} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 8" className={`h-2 w-10 ${tone}`} aria-hidden="true">
      <path d="M0 4 H34 M31.5 1.5 L36.5 4 L31.5 6.5" {...stroke} />
    </svg>
  );
}

function arrowTone(from: TraceStep | undefined, to: TraceStep | undefined): string {
  if (!from?.reached) return "text-slate-300";
  if (!to?.reached) return "text-blue-500";
  if (to.outcome === "error") return "text-rose-500";
  if (to.outcome === "retry") return "text-amber-500";
  return "text-ink";
}

function countLabel(step: TraceStep, spanish: boolean): string {
  if (!step.reached) return "—";
  if (step.id === "redis") return spanish ? "1 clave" : "1 key";
  if (step.id === "postgres" || step.id === "audit") return spanish ? "1 fila" : "1 row";
  if (step.id === "worker") return spanish ? "1 tarea" : "1 task";
  if (step.id === "sap") return spanish ? "1 llamada" : "1 call";
  const parts = [`${step.posts} POST`];
  if (step.gets > 0) parts.push(`${step.gets} GET`);
  return parts.join(" · ");
}

export function ArchitectureReplay() {
  const { t, locale } = useLocale();
  const replay = usePipelineReplay();
  const spanish = locale === "es";
  const currentLayer = replay.current ? layer(replay.current.id, replay.topology, spanish) : null;

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("input, textarea, select")) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      replay.prev();
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      replay.next();
    }
  }

  return (
    <Card title={t("replayTitle")} lede={t("replayLede")}>
      <section
        tabIndex={0}
        onKeyDown={onKeyDown}
        aria-label={t("replayTitle")}
        className="rounded-card outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button tone="quiet" onClick={replay.toStart} disabled={replay.last < 0} aria-label={t("toStart")}>
            |&lt;
          </Button>
          <Button tone="quiet" onClick={replay.prev} disabled={replay.cursor <= 0} aria-label={t("prevStep")}>
            {t("prevStep")}
          </Button>
          <p className="min-w-[12rem] font-mono text-[13px] text-muted">
            {replay.cursor < 0
              ? t("waitingOrder")
              : `${t("move")} ${replay.cursor + 1} / ${replay.steps.length} — ${currentLayer?.name ?? ""}`}
          </p>
          <Button tone="quiet" onClick={replay.next} disabled={replay.cursor < 0 || replay.cursor >= replay.last} aria-label={t("nextStep")}>
            {t("nextStep")}
          </Button>
          <Button tone="quiet" onClick={replay.toEnd} disabled={replay.last < 0} aria-label={t("toEnd")}>
            &gt;|
          </Button>
          <Button onClick={replay.togglePlay} disabled={replay.last < 0} aria-pressed={replay.playing}>
            {replay.playing ? t("pause") : t("play")}
          </Button>
          {replay.pinned ? (
            <Button tone="quiet" onClick={replay.follow}>
              {t("follow")}
            </Button>
          ) : null}
          <div className="ml-auto flex gap-2" role="group" aria-label={t("replayTitle")}>
            <Button tone={replay.topology === "local" ? "primary" : "quiet"} aria-pressed={replay.topology === "local"} onClick={() => replay.setTopology("local")}>
              {t("localMode")}
            </Button>
            <Button tone={replay.topology === "cloud" ? "primary" : "quiet"} aria-pressed={replay.topology === "cloud"} onClick={() => replay.setTopology("cloud")}>
              {t("cloudMode")}
            </Button>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto rounded-card border border-line bg-[#f6f6f7] bg-[linear-gradient(to_right,#e4e4e7_1px,transparent_1px),linear-gradient(to_bottom,#e4e4e7_1px,transparent_1px)] bg-[size:28px_28px] p-4">
          <div className="grid min-w-[760px] grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)_40px_minmax(0,1fr)_40px_minmax(0,1fr)] grid-rows-[auto_32px_auto_32px_auto_32px_auto] items-stretch">
            {lanes.map((lane) => (
              <div key={lane.key} className={`pointer-events-none relative z-0 rounded-card border border-dashed border-slate-300 bg-white/75 ${lane.at}`}>
                <span className="absolute left-2 top-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{t(lane.key)}</span>
              </div>
            ))}
            <ol className="contents">
              {replay.steps.map((step, position) => {
                const box = layer(step.id, replay.topology, spanish);
                const timing = step.timing === "measured" && step.elapsedMs != null
                  ? `+${step.elapsedMs} ms`
                  : step.timing === "included"
                    ? t("included")
                    : t("noProbe");
                return (
                  <li key={step.id} className={`relative z-10 flex p-2 pt-5 ${place[step.id]}`}>
                    <PipelineNodeCard
                      index={position + 1}
                      name={box.name}
                      role={box.role}
                      count={countLabel(step, spanish)}
                      timing={step.reached ? timing : t("noProbe")}
                      kind={box.kind}
                      outcome={step.outcome}
                      reached={step.reached}
                      current={position === replay.cursor}
                      past={replay.cursor > position && step.reached}
                    />
                  </li>
                );
              })}
            </ol>
            <div className="contents" aria-hidden="true">
              {links.map((link) => {
                const from = replay.steps.find((step) => step.id === link.from);
                const to = replay.steps.find((step) => step.id === link.to);
                return (
                  <div key={`${link.from}-${link.to}`} className={`relative z-10 flex items-center justify-center ${link.at}`}>
                    <FlowArrow direction={link.direction} tone={arrowTone(from, to)} />
                  </div>
                );
              })}
            </div>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2" aria-label={t("legend")}>
            {legend.map((item) => (
              <li key={item.kind} className="flex items-center gap-2 text-[12px] text-muted">
                <span className={`h-2.5 w-2.5 rounded-control border-2 ${kindSurface[item.kind]}`} aria-hidden="true" />
                {t(item.key)}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4 grid gap-2 border-t border-line pt-4" aria-live="polite">
          {replay.current && replay.action && currentLayer ? (
            <>
              <p>
                <span className="text-muted">{t("actor")}. </span>
                {currentLayer.name} — {currentLayer.role}
              </p>
              <p>
                <span className="text-muted">{t("actionWord")}. </span>
                {t(replay.action)}
              </p>
              <p className="font-mono text-[13px] text-muted">
                Idempotency-Key <span className="select-all text-ink">{replay.facts.key ?? "—"}</span>
              </p>
              <p className="font-mono text-[13px] text-muted">
                X-Request-ID <span className="select-all text-ink">{replay.facts.requestId ?? "—"}</span>
              </p>
              {replay.facts.etag ? (
                <p className="font-mono text-[13px] text-muted">
                  ETag <span className="select-all text-ink">{replay.facts.etag}</span>
                </p>
              ) : null}
              {replay.facts.sapOrderId ? (
                <p className="font-mono text-[13px] text-muted">
                  sap_order_id <span className="select-all text-ink">{replay.facts.sapOrderId}</span>
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-muted">{t("waitingOrder")}</p>
          )}
          {replay.topology === "local" ? <p className="text-[13px] text-muted">{t("localNote")}</p> : null}
        </div>
      </section>
    </Card>
  );
}

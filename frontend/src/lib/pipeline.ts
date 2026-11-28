import type { MessageKey } from "../i18n/messages";
import type { StepId, StepOutcome, TraceFacts, TraceStep, TimingKind } from "../types/trace";

const ORDER: StepId[] = ["client", "edge", "api", "redis", "postgres", "worker", "sap", "audit"];

function scenario(key: string | null): "happy" | "bad" | "fail" {
  if (key?.startsWith("BAD-")) return "bad";
  if (key?.startsWith("FAIL-")) return "fail";
  return "happy";
}

function step(
  id: StepId,
  reached: boolean,
  outcome: StepOutcome,
  timing: TimingKind,
  elapsedMs: number | null,
  posts = 0,
  gets = 0,
): TraceStep {
  return { id, reached, outcome, posts, gets, elapsedMs, timing };
}

export function buildSteps(facts: TraceFacts): TraceStep[] {
  const sent = facts.sentAt != null;
  const accepted = facts.acceptedAt != null && facts.httpStatus === 202;
  const failed = facts.failedAt != null && facts.errorStatus != null;
  const answered = accepted || failed;
  const replay = facts.idempotencyStatus === "replayed";
  const conflict = facts.errorStatus === 409 || facts.errorStatus === 422;
  const syncMs = answered && facts.sentAt != null
    ? (facts.acceptedAt ?? facts.failedAt ?? facts.sentAt) - facts.sentAt
    : null;
  const settled = facts.settledAt != null || facts.status === "TRANSFER_SUCCESSFUL" || facts.status === "TRANSFER_FAILED";
  const inTransfer = facts.inTransferAt != null || facts.status === "IN_TRANSFER" || settled;
  const kind = scenario(facts.key);
  const stopAtRedis = replay || (conflict && !accepted);

  const sapOutcome: StepOutcome = !inTransfer
    ? "idle"
    : !settled && kind === "fail"
      ? "retry"
      : facts.status === "TRANSFER_FAILED" || facts.settledStatus === "TRANSFER_FAILED"
        ? kind === "fail"
          ? "retry"
          : "error"
        : settled
          ? "ok"
          : "flight";

  const workerOutcome: StepOutcome = !accepted
    ? "idle"
    : sapOutcome === "retry"
      ? "retry"
      : sapOutcome === "error"
        ? "error"
        : settled
          ? "ok"
          : "flight";

  const workerMs = facts.inTransferAt != null && facts.acceptedAt != null
    ? facts.inTransferAt - facts.acceptedAt
    : null;
  const sapMs = facts.settledAt != null && facts.acceptedAt != null
    ? facts.settledAt - (facts.inTransferAt ?? facts.acceptedAt)
    : null;

  const byId: Record<StepId, TraceStep> = {
    client: step("client", sent, answered ? "ok" : sent ? "flight" : "idle", "none", null, sent ? 1 : 0),
    edge: step("edge", sent, answered ? "ok" : sent ? "flight" : "idle", answered ? "included" : "none", null, sent ? 1 : 0),
    api: step(
      "api",
      sent,
      answered ? "ok" : sent ? "flight" : "idle",
      answered ? "included" : "none",
      null,
      answered || sent ? 1 : 0,
      facts.pollCount,
    ),
    redis: step(
      "redis",
      answered,
      conflict && !accepted ? "error" : answered ? "ok" : "idle",
      answered ? "included" : "none",
      null,
      answered ? 1 : 0,
    ),
    postgres: step(
      "postgres",
      accepted && !stopAtRedis,
      accepted && !stopAtRedis ? "ok" : "idle",
      accepted && !stopAtRedis ? "measured" : "none",
      accepted && !stopAtRedis ? syncMs : null,
      accepted && !stopAtRedis ? 1 : 0,
    ),
    worker: step(
      "worker",
      accepted && !stopAtRedis,
      accepted && !stopAtRedis ? workerOutcome : "idle",
      workerMs != null ? "measured" : "none",
      workerMs,
      accepted && !stopAtRedis ? 1 : 0,
    ),
    sap: step("sap", accepted && !stopAtRedis && inTransfer, accepted && !stopAtRedis && inTransfer ? sapOutcome : "idle", sapMs != null ? "measured" : "none", sapMs, accepted && !stopAtRedis && inTransfer ? 1 : 0),
    audit: step(
      "audit",
      accepted && !stopAtRedis && (settled || facts.etag != null),
      accepted && !stopAtRedis && (settled || facts.etag != null) ? (sapOutcome === "error" ? "error" : "ok") : "idle",
      "none",
      null,
      accepted && !stopAtRedis && (settled || facts.etag != null) ? 1 : 0,
    ),
  };

  return ORDER.map((id) => byId[id]);
}

export function actionFor(step: TraceStep, facts: TraceFacts): MessageKey {
  if (step.id === "redis" && (facts.idempotencyStatus === "replayed" || (facts.errorStatus === 409 && facts.httpStatus !== 202))) {
    return "actRedisStop";
  }
  if (step.id === "sap" && facts.key?.startsWith("FAIL-")) return "actSapFail";
  if (step.id === "sap" && (facts.key?.startsWith("BAD-") || facts.status === "TRANSFER_FAILED" || facts.settledStatus === "TRANSFER_FAILED") && !facts.key?.startsWith("FAIL-")) {
    return "actSapBad";
  }
  const actions: Record<StepId, MessageKey> = {
    client: "actClient",
    edge: "actEdge",
    api: "actApi",
    redis: "actRedis",
    postgres: "actPostgres",
    worker: "actWorker",
    sap: "actSap",
    audit: "actAudit",
  };
  return actions[step.id];
}

export function lastReachedIndex(steps: TraceStep[]): number {
  let index = -1;
  steps.forEach((item, position) => {
    if (item.reached) index = position;
  });
  return index;
}

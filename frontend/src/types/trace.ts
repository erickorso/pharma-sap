export type TopologyMode = "cloud" | "local";

export type StepId = "client" | "edge" | "api" | "redis" | "postgres" | "worker" | "sap" | "audit";

export type StepOutcome = "idle" | "flight" | "ok" | "retry" | "error";

export type TimingKind = "none" | "measured" | "included";

export interface ReplayFacts {
  key: string | null;
  requestId: string | null;
  sentAt: number | null;
  acceptedAt: number | null;
  failedAt: number | null;
  httpStatus: number | null;
  errorStatus: number | null;
  idempotencyStatus: string | null;
  inTransferAt: number | null;
  settledAt: number | null;
  settledStatus: string | null;
  pollCount: number;
}

export interface TraceFacts extends ReplayFacts {
  status: string | null;
  etag: string | null;
  sapOrderId: string | null;
}

export interface TraceStep {
  id: StepId;
  reached: boolean;
  outcome: StepOutcome;
  posts: number;
  gets: number;
  elapsedMs: number | null;
  timing: TimingKind;
}

export const emptyReplay: ReplayFacts = {
  key: null,
  requestId: null,
  sentAt: null,
  acceptedAt: null,
  failedAt: null,
  httpStatus: null,
  errorStatus: null,
  idempotencyStatus: null,
  inTransferAt: null,
  settledAt: null,
  settledStatus: null,
  pollCount: 0,
};

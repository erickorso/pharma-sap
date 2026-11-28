import { describe, expect, it } from "vitest";
import { buildSteps } from "./pipeline";
import { emptyReplay, type TraceFacts } from "../types/trace";

function facts(patch: Partial<TraceFacts>): TraceFacts {
  return {
    ...emptyReplay,
    status: null,
    etag: null,
    sapOrderId: null,
    ...patch,
  };
}

describe("buildSteps", () => {
  it("keeps every hop dark until the browser sends", () => {
    expect(buildSteps(facts({})).every((step) => !step.reached)).toBe(true);
  });

  it("puts the measured round trip on the commit, not on each hop", () => {
    const steps = buildSteps(facts({
      key: "web-1",
      sentAt: 1_000,
      acceptedAt: 1_180,
      httpStatus: 202,
      status: "CREATION_PENDING",
    }));
    const postgres = steps.find((step) => step.id === "postgres");
    const redis = steps.find((step) => step.id === "redis");
    expect(postgres?.elapsedMs).toBe(180);
    expect(postgres?.timing).toBe("measured");
    expect(redis?.timing).toBe("included");
    expect(steps.find((step) => step.id === "sap")?.reached).toBe(false);
    expect(steps.find((step) => step.id === "worker")?.outcome).toBe("flight");
  });

  it("stops a conflict on the idempotency key", () => {
    const steps = buildSteps(facts({
      key: "web-1",
      sentAt: 1_000,
      failedAt: 1_040,
      errorStatus: 409,
      status: null,
    }));
    expect(steps.find((step) => step.id === "redis")?.outcome).toBe("error");
    expect(steps.find((step) => step.id === "postgres")?.reached).toBe(false);
  });

  it("marks FAIL as a retry and BAD as a reject", () => {
    const fail = buildSteps(facts({
      key: "FAIL-1",
      sentAt: 1_000,
      acceptedAt: 1_100,
      httpStatus: 202,
      status: "IN_TRANSFER",
      inTransferAt: 2_000,
    }));
    expect(fail.find((step) => step.id === "sap")?.outcome).toBe("retry");

    const bad = buildSteps(facts({
      key: "BAD-1",
      sentAt: 1_000,
      acceptedAt: 1_100,
      httpStatus: 202,
      status: "TRANSFER_FAILED",
      settledAt: 2_100,
      settledStatus: "TRANSFER_FAILED",
      etag: 'W/"1"',
    }));
    expect(bad.find((step) => step.id === "sap")?.outcome).toBe("error");
    expect(bad.find((step) => step.id === "audit")?.reached).toBe(true);
    expect(bad.find((step) => step.id === "sap")?.elapsedMs).toBe(1_000);
  });
});

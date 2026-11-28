import { describe, expect, it } from "vitest";
import { createIdempotencyKey, isOpenTransfer } from "./idempotency";

describe("createIdempotencyKey", () => {
  it("stays inside the API charset and the 50 character cap", () => {
    const key = createIdempotencyKey("BAD");
    expect(key.startsWith("BAD-")).toBe(true);
    expect(key.length).toBeLessThanOrEqual(50);
    expect(key).toMatch(/^[A-Za-z0-9._:-]+$/);
  });
});

describe("isOpenTransfer", () => {
  it("keeps polling until the worker closes the row", () => {
    expect(isOpenTransfer("CREATION_PENDING")).toBe(true);
    expect(isOpenTransfer("IN_TRANSFER")).toBe(true);
    expect(isOpenTransfer("TRANSFER_SUCCESSFUL")).toBe(false);
    expect(isOpenTransfer("TRANSFER_FAILED")).toBe(false);
  });
});

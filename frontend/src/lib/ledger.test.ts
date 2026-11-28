import { describe, expect, it } from "vitest";
import { ledgerPhase } from "./ledger";

describe("ledgerPhase", () => {
  it("follows the row status", () => {
    expect(ledgerPhase(null)).toBe("empty");
    expect(ledgerPhase("CREATION_PENDING")).toBe("pending");
    expect(ledgerPhase("IN_TRANSFER")).toBe("pending");
    expect(ledgerPhase("TRANSFER_SUCCESSFUL")).toBe("done");
    expect(ledgerPhase("TRANSFER_FAILED")).toBe("failed");
  });
});

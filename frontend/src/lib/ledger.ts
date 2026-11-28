export type LedgerPhase = "empty" | "pending" | "done" | "failed";

export function ledgerPhase(status: string | null | undefined): LedgerPhase {
  if (!status) return "empty";
  if (status === "TRANSFER_FAILED") return "failed";
  if (status === "TRANSFER_SUCCESSFUL") return "done";
  return "pending";
}

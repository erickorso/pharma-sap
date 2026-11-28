import type { BadgeTone } from "../components/ui/Badge";

export function statusTone(status: string): BadgeTone {
  if (status === "TRANSFER_SUCCESSFUL") return "ok";
  if (status === "TRANSFER_FAILED") return "danger";
  if (status === "CREATION_PENDING" || status === "IN_TRANSFER") return "warn";
  return "neutral";
}

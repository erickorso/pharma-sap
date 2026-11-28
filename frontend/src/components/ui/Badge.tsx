import { memo } from "react";

export type BadgeTone = "neutral" | "ok" | "warn" | "danger";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-bg text-ink",
  ok: "bg-ok-bg text-ok",
  warn: "bg-warn-bg text-warn",
  danger: "bg-danger-bg text-danger",
};

export const Badge = memo(function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: string }) {
  return (
    <span className={`inline-flex h-7 items-center rounded-full px-3 text-[13px] ${tones[tone]}`}>{children}</span>
  );
});

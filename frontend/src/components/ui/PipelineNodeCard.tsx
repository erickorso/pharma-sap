import { memo } from "react";
import type { StepOutcome } from "../../types/trace";

const currentTone: Record<Exclude<StepOutcome, "idle"> | "flight", string> = {
  flight: "border-blue-500 bg-blue-50 text-ink ring-4 ring-blue-500/15",
  ok: "border-emerald-500 bg-emerald-50 text-ink ring-4 ring-emerald-500/15",
  retry: "border-amber-500 bg-amber-50 text-ink ring-4 ring-amber-500/20 motion-safe:animate-pulse",
  error: "border-rose-500 bg-rose-50 text-ink ring-4 ring-rose-500/15",
};

interface PipelineNodeCardProps {
  index: number;
  name: string;
  role: string;
  count: string;
  timing: string;
  outcome: StepOutcome;
  reached: boolean;
  current: boolean;
  past: boolean;
}

export const PipelineNodeCard = memo(function PipelineNodeCard({
  index,
  name,
  role,
  count,
  timing,
  outcome,
  reached,
  current,
  past,
}: PipelineNodeCardProps) {
  const tone = !reached
    ? "border-slate-200 bg-slate-50 text-slate-400"
    : current
      ? currentTone[outcome === "idle" ? "flight" : outcome]
      : past && outcome === "error"
        ? "border-rose-300 bg-white text-ink"
        : past && outcome === "retry"
          ? "border-amber-300 bg-white text-ink"
          : "border-slate-300 bg-white text-ink";

  return (
    <article
      aria-current={current ? "step" : undefined}
      className={`min-h-[118px] rounded-card border p-3 transition-colors duration-300 ${tone}`}
    >
      <p className="font-mono text-[11px]">{String(index).padStart(2, "0")}</p>
      <h3 className="mt-1 text-[15px] font-medium leading-5">{name}</h3>
      <p className="text-[13px]">{role}</p>
      <p className="mt-3 font-mono text-[13px]">{count}</p>
      <p className="font-mono text-[13px]">{timing}</p>
    </article>
  );
});

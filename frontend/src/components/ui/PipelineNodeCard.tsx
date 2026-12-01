import { memo } from "react";
import type { StepOutcome } from "../../types/trace";

export type BoxKind = "client" | "edge" | "api" | "data" | "worker" | "external" | "audit";

export const kindSurface: Record<BoxKind, string> = {
  client: "border-cyan-700 bg-cyan-50",
  edge: "border-amber-600 bg-amber-50",
  api: "border-emerald-700 bg-emerald-50",
  data: "border-violet-700 bg-violet-50",
  worker: "border-orange-600 bg-orange-50",
  external: "border-slate-500 bg-slate-100",
  audit: "border-rose-600 bg-rose-50",
};

interface PipelineNodeCardProps {
  index: number;
  name: string;
  role: string;
  count: string;
  timing: string;
  kind: BoxKind;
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
  kind,
  outcome,
  current,
}: PipelineNodeCardProps) {
  const tone = kindSurface[kind];
  const mark = outcome === "error" ? "bg-rose-500" : outcome === "retry" ? "bg-amber-500 motion-safe:animate-pulse" : "";

  return (
    <article
      aria-current={current ? "step" : undefined}
      className={`relative min-h-[104px] w-full rounded-card border-2 p-3 text-ink transition-colors duration-300 ${tone} ${current ? "ring-2 ring-ink ring-offset-2" : ""}`}
    >
      {mark ? <span className={`absolute right-2 top-2 h-2 w-2 rounded-full ${mark}`} aria-hidden="true" /> : null}
      <p className="font-mono text-[11px]">{String(index).padStart(2, "0")}</p>
      <h3 className="mt-1 text-[15px] font-medium leading-5">{name}</h3>
      <p className="text-[13px]">{role}</p>
      <p className="mt-3 font-mono text-[13px]">{count}</p>
      <p className="font-mono text-[13px]">{timing}</p>
    </article>
  );
});

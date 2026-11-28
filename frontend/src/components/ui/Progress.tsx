import { memo } from "react";

export const Progress = memo(function Progress({ value, label }: { value: number; label: string }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div>
      <p className="text-[13px] text-muted">{label}</p>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-label={label}
      >
        <div className="progress-fill h-full rounded-full bg-accent" style={{ ["--progress" as string]: width / 100 }} />
      </div>
    </div>
  );
});

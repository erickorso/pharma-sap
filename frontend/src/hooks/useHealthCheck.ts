import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { queryKeys } from "../lib/queryKeys";
import { fetchHealth } from "../services/health";

export type HealthPhase = "loading" | "waking" | "up" | "down";

function useWakeProgress(active: boolean): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!active) {
      setProgress(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - started;
      setProgress(Math.min(90, Math.round((elapsed / 40_000) * 90)));
    }, 200);
    return () => window.clearInterval(timer);
  }, [active]);

  return progress;
}

export function useHealthCheck() {
  const query = useQuery({
    queryKey: queryKeys.health,
    queryFn: () => fetchHealth(),
    retry: 2,
    retryDelay: 1500,
    refetchInterval: (current) => (current.state.status === "success" ? 20_000 : 4_000),
    refetchOnWindowFocus: false,
  });

  const [slow, setSlow] = useState(false);
  const pending = query.isFetching && !query.data;

  useEffect(() => {
    if (!pending) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), 1200);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const phase: HealthPhase = query.data ? "up" : query.isError && !query.isFetching ? "down" : slow ? "waking" : "loading";
  const progress = useWakeProgress(phase === "waking");

  return {
    phase,
    progress: phase === "up" ? 100 : progress,
    correlationId: query.data?.meta.correlation_id ?? null,
    refetch: query.refetch,
  };
}

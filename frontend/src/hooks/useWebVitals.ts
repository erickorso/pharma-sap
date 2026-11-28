import { useEffect, useState } from "react";
import { onCLS, onINP, onLCP, type Metric } from "web-vitals";

export interface VisitVitals {
  lcp: number | null;
  cls: number | null;
  inp: number | null;
}

const empty: VisitVitals = { lcp: null, cls: null, inp: null };

export function useWebVitals(): VisitVitals {
  const [vitals, setVitals] = useState<VisitVitals>(empty);

  useEffect(() => {
    const write = (key: keyof VisitVitals) => (metric: Metric) => {
      setVitals((current) => ({ ...current, [key]: metric.value }));
    };
    onLCP(write("lcp"));
    onCLS(write("cls"));
    onINP(write("inp"));
  }, []);

  return vitals;
}

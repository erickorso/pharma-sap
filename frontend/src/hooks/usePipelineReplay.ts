import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { actionFor, buildSteps, lastReachedIndex } from "../lib/pipeline";
import { queryKeys } from "../lib/queryKeys";
import { emptyReplay, type ReplayFacts, type TopologyMode, type TraceFacts } from "../types/trace";
import { useActiveOrderId, useOrderQuery } from "./useOrderQuery";

function useReplayFacts(): ReplayFacts {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.replay,
    queryFn: () => Promise.resolve(queryClient.getQueryData<ReplayFacts>(queryKeys.replay) ?? emptyReplay),
    enabled: false,
    initialData: () => queryClient.getQueryData<ReplayFacts>(queryKeys.replay) ?? emptyReplay,
  });
  return query.data ?? emptyReplay;
}

export function usePipelineReplay() {
  const queryClient = useQueryClient();
  const orderId = useActiveOrderId();
  const order = useOrderQuery(orderId);
  const facts = useReplayFacts();
  const [topology, setTopology] = useState<TopologyMode>("local");
  const [index, setIndex] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const view = order.data;
    if (!view) return;
    const now = Date.now();
    queryClient.setQueryData<ReplayFacts>(queryKeys.replay, (prev) => {
      if (!prev) return prev;
      if (view.status === "IN_TRANSFER" && prev.inTransferAt == null) return { ...prev, inTransferAt: now };
      if ((view.status === "TRANSFER_SUCCESSFUL" || view.status === "TRANSFER_FAILED") && prev.settledAt == null) {
        return { ...prev, settledAt: now, settledStatus: view.status };
      }
      return prev;
    });
  }, [order.data, queryClient]);

  const traceFacts: TraceFacts = useMemo(
    () => ({
      ...facts,
      status: order.data?.status ?? null,
      etag: order.data?.etag ?? null,
      sapOrderId: order.data?.sap_order_id ?? null,
    }),
    [facts, order.data],
  );
  const steps = useMemo(() => buildSteps(traceFacts), [traceFacts]);
  const last = lastReachedIndex(steps);

  useEffect(() => {
    setPinned(false);
    setPlaying(false);
  }, [facts.sentAt]);

  useEffect(() => {
    if (!pinned && last >= 0) setIndex(last);
  }, [facts.sentAt, last, pinned]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setIndex((current) => {
        if (current >= last) {
          setPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 700);
    return () => window.clearInterval(timer);
  }, [playing, last]);

  const cursor = last < 0 ? -1 : Math.min(index, last);
  const current = cursor >= 0 ? steps[cursor] : null;

  function go(next: number) {
    setPinned(true);
    setPlaying(false);
    setIndex(Math.max(0, Math.min(next, Math.max(last, 0))));
  }

  return {
    topology,
    setTopology,
    steps,
    cursor,
    last,
    current,
    action: current ? actionFor(current, traceFacts) : null,
    facts: traceFacts,
    playing,
    pinned,
    togglePlay: () => {
      setPinned(true);
      setPlaying((value) => !value);
    },
    follow: () => {
      setPinned(false);
      setPlaying(false);
      if (last >= 0) setIndex(last);
    },
    toStart: () => go(0),
    prev: () => go(cursor - 1),
    next: () => go(cursor + 1),
    toEnd: () => go(last),
  };
}

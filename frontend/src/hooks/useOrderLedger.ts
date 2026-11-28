import { useQuery } from "@tanstack/react-query";
import { isOpenTransfer } from "../lib/idempotency";
import { queryKeys } from "../lib/queryKeys";
import { getLedger } from "../services/orders";
import { useOrderQuery } from "./useOrderQuery";

export function useOrderLedger(orderId: string | null) {
  const order = useOrderQuery(orderId);
  return useQuery({
    queryKey: queryKeys.ledger(orderId ?? "none"),
    enabled: Boolean(orderId),
    queryFn: async () => (await getLedger(orderId as string)).data,
    refetchInterval: (query) => {
      if (isOpenTransfer(order.data?.status)) return 1000;
      const keyStatus = query.state.data?.idempotency_records?.status;
      const published = query.state.data?.order_outbox?.published_at;
      if (order.data?.status === "TRANSFER_SUCCESSFUL" && keyStatus && keyStatus !== "COMPLETED") return 1000;
      if (order.data?.status === "TRANSFER_FAILED" && !published) return 1000;
      return false;
    },
  });
}

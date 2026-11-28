import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isOpenTransfer } from "../lib/idempotency";
import { queryKeys } from "../lib/queryKeys";
import { getOrder } from "../services/orders";
import type { OrderDraft } from "../types/order";

export function useActiveOrderId(): string | null {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.activeOrder,
    queryFn: () => Promise.resolve(queryClient.getQueryData<string>(queryKeys.activeOrder) ?? null),
    staleTime: Infinity,
    initialData: () => queryClient.getQueryData<string>(queryKeys.activeOrder) ?? null,
  });
  return query.data;
}

export function useOrderQuery(orderId: string | null) {
  return useQuery({
    queryKey: queryKeys.order(orderId ?? "none"),
    enabled: Boolean(orderId),
    queryFn: async () => {
      const result = await getOrder(orderId as string);
      return result.data;
    },
    refetchInterval: (query) => (isOpenTransfer(query.state.data?.status) ? 1000 : false),
  });
}

export function useOrderDraft() {
  return useQuery<OrderDraft | null>({
    queryKey: queryKeys.draft,
    queryFn: () => Promise.resolve(null),
    enabled: false,
    initialData: null,
  });
}

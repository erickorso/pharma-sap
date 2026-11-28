import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../lib/queryKeys";
import { patchOrder } from "../services/orders";

interface PatchInput {
  orderId: string;
  quantity: string;
  etag: string;
}

export function useOrderUpdate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, quantity, etag }: PatchInput) => patchOrder(orderId, quantity, etag),
    retry: false,
    onMutate: async ({ orderId }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.order(orderId) });
    },
    onSuccess: (result) => {
      const etag = result.etag ?? result.data.etag;
      queryClient.setQueryData(queryKeys.order(result.data.order_id), {
        ...result.data,
        etag,
      });
      queryClient.setQueryData(queryKeys.trace(result.data.order_id), result.meta.correlation_id);
    },
  });
}

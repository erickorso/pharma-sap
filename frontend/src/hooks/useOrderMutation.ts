import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../lib/queryKeys";
import { isApiError } from "../services/http";
import { createOrder } from "../services/orders";
import type { OrderDraft, OrderPayload, OrderView } from "../types/order";
import { emptyReplay, type ReplayFacts } from "../types/trace";
import { useIdempotency } from "./useIdempotency";

export function useOrderMutation() {
  const queryClient = useQueryClient();
  const { key, reset } = useIdempotency();

  const mutation = useMutation({
    mutationFn: (body: OrderPayload) => createOrder(body, key),
    retry: false,
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.draft });
      const previous = queryClient.getQueryData<OrderDraft>(queryKeys.draft);
      const draft: OrderDraft = {
        status: "CREATION_PENDING",
        customer_cuid: body.customer_cuid,
        product_sku: body.product_sku,
        quantity: body.quantity,
        market_id: body.market_id,
      };
      queryClient.setQueryData(queryKeys.draft, draft);
      queryClient.setQueryData<ReplayFacts>(queryKeys.replay, {
        ...emptyReplay,
        key,
        sentAt: Date.now(),
      });
      return { previous };
    },
    onError: (error, _body, context) => {
      queryClient.setQueryData(queryKeys.draft, context?.previous ?? null);
      queryClient.setQueryData<ReplayFacts>(queryKeys.replay, (prev) => ({
        ...(prev ?? emptyReplay),
        failedAt: Date.now(),
        errorStatus: isApiError(error) ? error.status : null,
        requestId: isApiError(error) ? error.correlationId : prev?.requestId ?? null,
      }));
    },
    onSuccess: (result, body) => {
      const view: OrderView = {
        order_id: result.data.order_id,
        status: result.data.status,
        business_object_id: queryClient.getQueryData<string>(queryKeys.idempotency) ?? key,
        customer_cuid: body.customer_cuid,
        market_id: body.market_id,
        product_sku: body.product_sku,
        quantity: body.quantity,
        etag: null,
        sap_order_id: null,
      };
      queryClient.setQueryData(queryKeys.order(result.data.order_id), view);
      queryClient.setQueryData(queryKeys.trace(result.data.order_id), result.meta.correlation_id);
      queryClient.setQueryData<ReplayFacts>(queryKeys.replay, (prev) => ({
        ...(prev ?? emptyReplay),
        key,
        acceptedAt: Date.now(),
        httpStatus: 202,
        requestId: result.meta.correlation_id,
        idempotencyStatus: result.idempotencyStatus,
      }));
      queryClient.setQueryData(queryKeys.activeOrder, result.data.order_id);
      queryClient.removeQueries({ queryKey: queryKeys.draft });
    },
  });

  return { ...mutation, key, resetKey: reset };
}

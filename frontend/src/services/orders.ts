import type { OrderCreated, OrderLedger, OrderPayload, OrderView } from "../types/order";
import { request } from "./http";

export function createOrder(body: OrderPayload, idempotencyKey: string) {
  return request<OrderCreated>("/orders", {
    method: "POST",
    body,
    headers: {
      "Idempotency-Key": idempotencyKey,
      "X-Actor": "web",
    },
  });
}

export function getLedger(orderId: string) {
  return request<OrderLedger>(`/orders/${orderId}/ledger`);
}

export async function getOrder(orderId: string) {
  const result = await request<OrderView>(`/orders/${orderId}`);
  if (!result.data.etag && result.etag) {
    return { ...result, data: { ...result.data, etag: result.etag } };
  }
  return result;
}

export function patchOrder(orderId: string, quantity: string, etag: string) {
  return request<OrderView>(`/orders/${orderId}`, {
    method: "PATCH",
    body: { quantity },
    headers: {
      "If-Match": etag,
      "X-Actor": "web",
    },
  });
}

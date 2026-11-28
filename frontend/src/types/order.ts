export interface ApiMeta {
  timestamp: string;
  correlation_id: string;
}

export interface InvalidParam {
  name: string;
  reason: string;
}

export interface ProblemDetail {
  code: string;
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  invalid_params?: InvalidParam[] | null;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: ProblemDetail | null;
  meta: ApiMeta;
}

export interface OrderPayload {
  customer_cuid: string;
  product_sku: string;
  quantity: string;
  market_id: string;
}

export interface OrderCreated {
  order_id: string;
  status: string;
}

export interface OrderView {
  order_id: string;
  status: string;
  business_object_id: string;
  customer_cuid: string;
  market_id: string;
  product_sku: string;
  quantity: string;
  etag: string | null;
  sap_order_id: string | null;
}

export interface OrderDraft {
  status: "CREATION_PENDING";
  customer_cuid: string;
  product_sku: string;
  quantity: string;
  market_id: string;
}

export interface HealthData {
  status: string;
}

export interface ApiSuccess<T> {
  data: T;
  meta: ApiMeta;
  etag: string | null;
  idempotencyStatus: string | null;
}

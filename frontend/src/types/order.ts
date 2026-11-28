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

export interface LedgerAudit {
  action: string;
  actor: string;
  timestamp: string;
  new_state: Record<string, unknown> | null;
}

export interface OrderLedger {
  pharma_orders: {
    order_id: string;
    customer_cuid: string;
    product_sku: string;
    quantity: string;
    status: string;
    sap_order_id: string | null;
    etag: string | null;
  };
  idempotency_records: {
    idempotency_key: string;
    status: string;
    request_hash: string;
  } | null;
  order_outbox: {
    id: string;
    order_id: string;
    published_at: string | null;
  } | null;
  audit_logs: LedgerAudit[];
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

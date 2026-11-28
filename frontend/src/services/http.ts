import type { ApiEnvelope, ApiSuccess, ProblemDetail } from "../types/order";
import { clearSession, readToken } from "./session";

export class ApiError extends Error {
  readonly status: number;
  readonly problem: ProblemDetail | null;
  readonly correlationId: string | null;

  constructor(status: number, problem: ProblemDetail | null, correlationId: string | null) {
    super(problem?.detail ?? `Request failed (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.problem = problem;
    this.correlationId = correlationId;
  }
}

const base = (import.meta.env.VITE_API_BASE ?? "").replace(/\/$/, "");

export function apiUrl(path: string): string {
  return `${base}${path}`;
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  headers?: Record<string, string>;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<ApiSuccess<T>> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (!headers.has("X-Correlation-ID") && !headers.has("X-Request-ID")) {
    const requestId = crypto.randomUUID();
    headers.set("X-Correlation-ID", requestId);
    headers.set("X-Request-ID", requestId);
  } else if (!headers.has("X-Request-ID")) {
    headers.set("X-Request-ID", headers.get("X-Correlation-ID") ?? crypto.randomUUID());
  }
  const token = readToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(apiUrl(path), {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
  });

  if (response.status === 401) {
    clearSession();
  }

  const envelope = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || !envelope.success || envelope.data === null) {
    throw new ApiError(response.status, envelope.error, envelope.meta?.correlation_id ?? null);
  }

  return {
    data: envelope.data,
    meta: envelope.meta,
    etag: response.headers.get("ETag"),
    idempotencyStatus: response.headers.get("Idempotency-Status"),
  };
}

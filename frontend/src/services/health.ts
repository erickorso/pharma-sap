import type { HealthData } from "../types/order";
import { request } from "./http";

export function fetchHealth() {
  return request<HealthData>("/health");
}

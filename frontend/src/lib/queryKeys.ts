export const queryKeys = {
  health: ["health"] as const,
  activeOrder: ["order", "active"] as const,
  order: (id: string) => ["order", id] as const,
  idempotency: ["idempotency", "current"] as const,
  draft: ["order", "draft"] as const,
};

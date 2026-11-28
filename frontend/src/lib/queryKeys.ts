export const queryKeys = {
  health: ["health"] as const,
  activeOrder: ["order", "active"] as const,
  order: (id: string) => ["order", id] as const,
  ledger: (id: string) => ["order", id, "ledger"] as const,
  trace: (id: string) => ["order", id, "trace"] as const,
  idempotency: ["idempotency", "current"] as const,
  draft: ["order", "draft"] as const,
  replay: ["replay", "current"] as const,
};

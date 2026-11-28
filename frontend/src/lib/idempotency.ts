const KEY = /^[A-Za-z0-9._:-]{1,50}$/;

export function createIdempotencyKey(prefix = "web"): string {
  const salt = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const key = `${prefix}-${salt}`.slice(0, 50);
  if (!KEY.test(key)) {
    throw new Error("Idempotency key is outside the API contract.");
  }
  return key;
}

export function isOpenTransfer(status: string | undefined): boolean {
  return status === "CREATION_PENDING" || status === "IN_TRANSFER";
}

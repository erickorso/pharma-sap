import { useState, type FormEvent } from "react";
import { isApiError } from "../../services/http";
import { useOrderDraft } from "../../hooks/useOrderQuery";
import { useOrderMutation } from "../../hooks/useOrderMutation";
import type { OrderPayload } from "../../types/order";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";

const scenarios = [
  { prefix: "web", label: "Happy path" },
  { prefix: "BAD", label: "BAD prefix" },
  { prefix: "FAIL", label: "FAIL prefix" },
] as const;

const initial: OrderPayload = {
  customer_cuid: "b9a23ee0-238d-43e9-aa64-666ad1111111",
  product_sku: "PARA-500",
  quantity: "2.00",
  market_id: "ES01",
};

export function OrderConsole() {
  const order = useOrderMutation();
  const draft = useOrderDraft();
  const [form, setForm] = useState<OrderPayload>(initial);
  const [scenario, setScenario] = useState<(typeof scenarios)[number]["prefix"]>("web");

  function update(field: keyof OrderPayload, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    order.mutate(form);
  }

  const problem = isApiError(order.error) ? order.error.problem : null;
  const accepted = order.data?.data;

  return (
    <Card
      id="console"
      title="Order"
      lede="One key, one row. A second click with this key returns 409 while the worker is still in flight."
    >
      <form className="grid gap-3" onSubmit={onSubmit}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="SAP scenario">
          {scenarios.map((item) => (
            <Button
              key={item.prefix}
              tone={scenario === item.prefix ? "primary" : "quiet"}
              aria-pressed={scenario === item.prefix}
              disabled={order.isPending}
              onClick={() => {
                setScenario(item.prefix);
                order.resetKey(item.prefix);
                order.reset();
              }}
            >
              {item.label}
            </Button>
          ))}
        </div>
        <p className="font-mono text-[13px] text-muted">
          Idempotency key <span className="text-ink">{order.key}</span>
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Customer" name="customer_cuid" value={form.customer_cuid} onChange={(event) => update("customer_cuid", event.target.value)} required />
          <Input label="SKU" name="product_sku" value={form.product_sku} onChange={(event) => update("product_sku", event.target.value)} required />
          <Input label="Quantity" name="quantity" inputMode="decimal" value={form.quantity} onChange={(event) => update("quantity", event.target.value)} required />
          <Input label="Market" name="market_id" value={form.market_id} onChange={(event) => update("market_id", event.target.value)} required />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="submit" pending={order.isPending}>
            Send order
          </Button>
          <Button
            tone="quiet"
            onClick={() => {
              order.reset();
              order.resetKey(scenario);
            }}
            disabled={order.isPending}
          >
            New key
          </Button>
        </div>
      </form>

      <div className="mt-5 min-h-16" aria-live="polite">
        {order.isPending || draft.data ? (
          <p className="text-muted">Held locally as creation pending, until the API answers.</p>
        ) : null}
        {accepted ? (
          <p className="flex flex-wrap items-center gap-2">
            <Badge tone="ok">{order.data?.idempotencyStatus === "replayed" ? "202 replayed" : "202 accepted"}</Badge>
            <span className="font-mono text-[13px]">{accepted.order_id}</span>
          </p>
        ) : null}
        {problem ? (
          <p className="mt-3 text-danger">
            {problem.status} {problem.code}. {problem.detail}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

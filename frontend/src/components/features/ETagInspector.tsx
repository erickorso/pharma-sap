import { useState, type FormEvent } from "react";
import { useActiveOrderId, useOrderQuery } from "../../hooks/useOrderQuery";
import { useOrderUpdate } from "../../hooks/useOrderUpdate";
import { statusTone } from "../../lib/status";
import { isApiError } from "../../services/http";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";

export function ETagInspector() {
  const orderId = useActiveOrderId();
  const order = useOrderQuery(orderId);
  const update = useOrderUpdate();
  const [quantity, setQuantity] = useState("3.00");
  const view = order.data;
  const problem = isApiError(update.error) ? update.error.problem : null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!view?.etag || !orderId) return;
    update.mutate({ orderId, quantity, etag: view.etag });
  }

  return (
    <Card
      title="ETag"
      lede="The patch leaves this browser only when If-Match matches the etag the worker stored."
    >
      {!orderId ? <p className="text-muted">Send an order to inspect its etag.</p> : null}
      {orderId && order.isLoading ? <div className="h-16 animate-pulse rounded-xl bg-bg" /> : null}
      {order.isError ? (
        <p className="text-danger">
          The order could not be read.{" "}
          <Button tone="quiet" onClick={() => void order.refetch()}>
            Try again
          </Button>
        </p>
      ) : null}
      {view ? (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone(view.status)}>{view.status}</Badge>
            <span className="font-mono text-[13px] text-muted">{view.order_id}</span>
          </div>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-[13px] text-muted">SAP order</dt>
              <dd className="font-mono text-[13px]">{view.sap_order_id ?? "Waiting on the worker"}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">ETag</dt>
              <dd className="font-mono text-[13px]">{update.data?.data.etag ?? view.etag ?? "Not stored yet"}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Business object</dt>
              <dd className="font-mono text-[13px]">{view.business_object_id}</dd>
            </div>
          </dl>
          <form className="flex flex-wrap items-end gap-3" onSubmit={onSubmit}>
            <div className="w-40">
              <Input label="New quantity" name="patch_quantity" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
            </div>
            <Button type="submit" pending={update.isPending} disabled={!view.etag}>
              Patch
            </Button>
          </form>
          {problem ? (
            <p className="text-danger">
              {problem.status} {problem.code}. {problem.detail}
            </p>
          ) : null}
          {update.data ? <p className="text-ok">Stored etag is now {update.data.data.etag}.</p> : null}
        </div>
      ) : null}
    </Card>
  );
}

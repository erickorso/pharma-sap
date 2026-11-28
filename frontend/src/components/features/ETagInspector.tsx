import { useState, type FormEvent } from "react";
import { useActiveOrderId, useOrderQuery, useOrderTrace } from "../../hooks/useOrderQuery";
import { useOrderUpdate } from "../../hooks/useOrderUpdate";
import { statusTone } from "../../lib/status";
import { isApiError } from "../../services/http";
import { useLocale } from "../../i18n/LocaleProvider";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";

export function ETagInspector() {
  const { t } = useLocale();
  const orderId = useActiveOrderId();
  const order = useOrderQuery(orderId);
  const requestId = useOrderTrace(orderId);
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
      title={t("etagTitle")}
      lede={t("etagLede")}
    >
      {!orderId ? <p className="text-muted">{t("sendFirst")}</p> : null}
      {orderId && order.isLoading ? <div className="h-16 animate-pulse rounded-xl bg-bg" /> : null}
      {order.isError ? (
        <p className="text-danger">
          {t("readFailed")}{" "}
          <Button tone="quiet" onClick={() => void order.refetch()}>
            {t("tryAgain")}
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
              <dt className="text-[13px] text-muted">{t("sapOrder")}</dt>
              <dd className="font-mono text-[13px]">{view.sap_order_id ?? t("waitingWorker")}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">{t("etagLabel")}</dt>
              <dd className="font-mono text-[13px]">{update.data?.data.etag ?? view.etag ?? t("notStored")}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">{t("businessObject")}</dt>
              <dd className="font-mono text-[13px]">{view.business_object_id}</dd>
            </div>
            {requestId ? (
              <div className="sm:col-span-3">
                <dt className="text-[13px] text-muted">{t("requestId")}</dt>
                <dd className="select-all font-mono text-[13px]">{requestId}</dd>
              </div>
            ) : null}
          </dl>
          <form className="flex flex-wrap items-end gap-3" onSubmit={onSubmit}>
            <div className="w-40">
              <Input label={t("newQuantity")} name="patch_quantity" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
            </div>
            <Button type="submit" pending={update.isPending} disabled={!view.etag}>
              {t("patch")}
            </Button>
          </form>
          {problem ? (
            <p className="text-danger">
              {problem.status} {problem.code}. {problem.detail}
            </p>
          ) : null}
          {update.data ? <p className="text-ok">{t("storedNow")} {update.data.data.etag}.</p> : null}
        </div>
      ) : null}
    </Card>
  );
}

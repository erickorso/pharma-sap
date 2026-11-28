import { memo, useMemo, useState, type KeyboardEvent } from "react";
import { useOrderLedger } from "../../hooks/useOrderLedger";
import { useActiveOrderId, useOrderQuery } from "../../hooks/useOrderQuery";
import { ledgerPhase } from "../../lib/ledger";
import { useLocale } from "../../i18n/LocaleProvider";
import type { MessageKey } from "../../i18n/messages";
import type { OrderLedger } from "../../types/order";
import { Button } from "../ui/Button";

const tables = ["pharma_orders", "idempotency_records", "order_outbox", "audit_logs"] as const;
type TableId = (typeof tables)[number];

const columns: Record<TableId, string[]> = {
  pharma_orders: ["order_id", "customer_cuid", "product_sku", "quantity", "status", "sap_order_id", "etag"],
  idempotency_records: ["idempotency_key", "status", "request_hash"],
  order_outbox: ["id", "order_id", "published_at"],
  audit_logs: ["action", "actor", "timestamp", "new_state"],
};

const phaseKey: Record<ReturnType<typeof ledgerPhase>, MessageKey> = {
  empty: "ledgerEmpty",
  pending: "ledgerPending",
  done: "ledgerDone",
  failed: "ledgerFailed",
};

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? "—");
}

function text(value: unknown): string {
  if (value == null || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function rowsFor(table: TableId, ledger: OrderLedger | undefined): string[][] {
  if (!ledger) return [];
  if (table === "pharma_orders") {
    const row = ledger.pharma_orders;
    return [columns.pharma_orders.map((key) => text(row[key as keyof typeof row]))];
  }
  if (table === "idempotency_records") {
    const row = ledger.idempotency_records;
    if (!row) return [];
    return [columns.idempotency_records.map((key) => text(row[key as keyof typeof row]))];
  }
  if (table === "order_outbox") {
    const row = ledger.order_outbox;
    if (!row) return [];
    return [columns.order_outbox.map((key) => text(row[key as keyof typeof row]))];
  }
  return ledger.audit_logs.map((row) => columns.audit_logs.map((key) => text(row[key as keyof typeof row])));
}

export const DatabaseInspector = memo(function DatabaseInspector() {
  const { t } = useLocale();
  const orderId = useActiveOrderId();
  const order = useOrderQuery(orderId);
  const ledger = useOrderLedger(orderId);
  const [open, setOpen] = useState(true);
  const [table, setTable] = useState<TableId>("pharma_orders");
  const phase = ledgerPhase(order.data?.status);
  const explanation = fill(t(phaseKey[phase]), {
    orderStatus: order.data?.status ?? "—",
    keyStatus: ledger.data?.idempotency_records?.status ?? "—",
  });
  const rows = useMemo(() => rowsFor(table, ledger.data), [table, ledger.data]);

  function onTabsKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = tables.indexOf(table);
    const next =
      event.key === "ArrowRight" ? tables[(index + 1) % tables.length]
      : event.key === "ArrowLeft" ? tables[(index - 1 + tables.length) % tables.length]
      : event.key === "Home" ? tables[0]
      : event.key === "End" ? tables[tables.length - 1]
      : null;
    if (!next) return;
    event.preventDefault();
    setTable(next);
    document.getElementById(`ledger-tab-${next}`)?.focus();
  }

  return (
    <section className="min-w-0 rounded-card border border-line bg-surface p-6 shadow-card">
      <button
        type="button"
        className="flex w-full cursor-pointer items-start justify-between gap-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        aria-expanded={open}
        aria-controls="database-inspector"
        onClick={() => setOpen((value) => !value)}
      >
        <span>
          <h2 className="text-[22px] font-medium leading-7 tracking-[-0.02em]">{t("ledgerTitle")}</h2>
          <p className="mt-1 max-w-[62ch] text-muted">{t("ledgerLede")}</p>
        </span>
        <span className="mt-1 text-[13px] text-muted">{open ? t("ledgerHide") : t("ledgerShow")}</span>
      </button>
      {open ? (
        <div id="database-inspector" className="mt-5 grid gap-4">
          <div className="flex gap-3 rounded-control border border-line bg-bg p-4" role="status">
            <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true">
              <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.25" />
              <path d="M8 7.2v4" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
              <circle cx="8" cy="4.8" r="0.7" fill="currentColor" />
            </svg>
            <p className="text-[14px] leading-6">{explanation}</p>
          </div>
          {ledger.isError ? (
            <p className="text-danger">
              {t("readFailed")}{" "}
              <Button tone="quiet" onClick={() => void ledger.refetch()}>
                {t("tryAgain")}
              </Button>
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("ledgerTitle")} onKeyDown={onTabsKey}>
            {tables.map((id) => {
              const selected = id === table;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`ledger-tab-${id}`}
                  aria-selected={selected}
                  aria-controls={`ledger-panel-${id}`}
                  tabIndex={selected ? 0 : -1}
                  className={`inline-flex h-8 cursor-pointer items-center rounded-control px-3 font-mono text-[12px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${selected ? "bg-accent text-on-accent" : "border border-line bg-surface"}`}
                  onClick={() => setTable(id)}
                >
                  {id}
                </button>
              );
            })}
          </div>
          <div role="tabpanel" id={`ledger-panel-${table}`} aria-labelledby={`ledger-tab-${table}`} className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-mono text-[12px]">
              <caption className="sr-only">{table}</caption>
              <thead>
                <tr className="border-b border-line text-muted">
                  {columns[table].map((name) => (
                    <th key={name} scope="col" className="px-2 py-2 font-normal">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td className="px-2 py-3 text-muted" colSpan={columns[table].length}>
                      {t("ledgerNone")}
                    </td>
                  </tr>
                ) : (
                  rows.map((row, rowIndex) => (
                    <tr key={`${row[0]}-${rowIndex}`} className="border-b border-line align-top">
                      {row.map((value, index) => {
                        const full = columns[table][index] === "new_state" && value !== "—";
                        return (
                          <td
                            key={columns[table][index]}
                            title={full ? value : undefined}
                            className={
                              full
                                ? "max-w-[36ch] overflow-x-auto whitespace-nowrap px-2 py-2 [scrollbar-width:thin]"
                                : "px-2 py-2"
                            }
                          >
                            {value}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
});

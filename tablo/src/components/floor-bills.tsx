import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { parcelApi, type UpiQrResponseDto } from "@/services/parcel";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCanPrintBills } from "@/hooks/use-auth";
import { useFloorOperation } from "@/hooks/use-floor-operation";
import {
  serviceDeskRequest,
  type BillReview,
  type TableBill,
  type ServiceTable,
} from "@/services/service-desk";
import { PaymentReceipt } from "./payment-receipt";
import { UnpaidBillPreview } from "./unpaid-bill-preview";
import { formatShareDescription, resolveBillNumber, invoiceTaxes } from "@/services/receipt-print";
import { formatINR } from "@/lib/mock-data";
const input = "rounded-xl border bg-background px-3 py-2 text-sm";
const button = "rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-40";

export function FloorBills({
  restaurantId,
  employeeId,
  tableId,
  groupId,
  review,
  tables,
  onTransferred,
  billingOnly = false,
}: {
  restaurantId: string;
  employeeId: string;
  tableId: string;
  groupId: string;
  review?: BillReview;
  tables: ServiceTable[];
  onTransferred: (id: string) => void;
  billingOnly?: boolean;
}) {
  const cache = useQueryClient();
  const [label, setLabel] = useState("");
  const [target, setTarget] = useState("");
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [paidBill, setPaidBill] = useState<{ id: string; print: boolean } | null>(null);
  const receipt = useQuery({
    queryKey: ["completedBillReceipt", restaurantId, paidBill?.id],
    queryFn: () => serviceDeskRequest<TableBill>(restaurantId, `bills/${paidBill!.id}/receipt`),
    enabled: !!paidBill,
  });
  const refresh = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ["tableBill", restaurantId] }),
      cache.invalidateQueries({ queryKey: ["serviceTables", restaurantId] }),
      cache.invalidateQueries({ queryKey: ["diningGroups", restaurantId] }),
      cache.invalidateQueries({ queryKey: ["orders"] }),
      cache.invalidateQueries({ queryKey: ["paymentReports", restaurantId] }),
    ]);
  };
  const op = useFloorOperation(restaurantId, employeeId, `${tableId}_${groupId}_visit`, refresh);
  const base = `tables/${tableId}`;
  return (
    <div className="space-y-5">
      {!billingOnly && <section className="rounded-2xl border p-4">
        <h3 className="font-semibold">Dining groups and transfers</h3>
        <p className="my-2 text-xs text-muted-foreground">
          Groups A/B have independent orders and bills. Existing whole-table bills stay under Whole
          table.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="New group label"
            placeholder="A, B…"
            className={input}
            value={label}
            maxLength={8}
            onChange={(e) => setLabel(e.target.value.toUpperCase())}
          />
          <button
            className={button}
            disabled={!label || op.busy || !!op.pending}
            onClick={() => void op.run(`${base}/groups`, { label })}
          >
            Create group
          </button>
          {groupId && (
            <button
              className={button}
              disabled={op.busy || !!op.pending}
              onClick={() => void op.run(`${base}/groups/${groupId}/close`, {})}
            >
              Close settled group
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <label className="grid gap-1 text-sm">
            Transfer destination
            <select
              className={input}
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                setConfirmTransfer(false);
              }}
            >
              <option value="">Choose empty table</option>
              {tables
                .filter((t) => t.isActive && t.id !== tableId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    Table {t.tableNumber}
                  </option>
                ))}
            </select>
          </label>
          <button
            className={button}
            disabled={!target || op.busy || !!op.pending}
            onClick={() => setConfirmTransfer(true)}
          >
            Review transfer
          </button>
        </div>
        {confirmTransfer && (
          <div className="mt-3 rounded-xl bg-secondary p-3">
            <p>
              Move this {groupId ? "group" : "whole-table visit"}, its open bills, food and service
              requests to Table {tables.find((t) => t.id === target)?.tableNumber}? An occupied
              destination will be rejected.
            </p>
            <button
              className={`${button} mt-2`}
              disabled={op.busy || !!op.pending}
              onClick={async () => {
                const completed = await op.run(`${base}/transfer`, {
                  destinationTableId: target,
                  diningGroupId: groupId || null,
                });
                if (completed) onTransferred(target);
                setConfirmTransfer(false);
              }}
            >
              Confirm transfer
            </button>
            <button className={button} onClick={() => setConfirmTransfer(false)}>
              Cancel
            </button>
          </div>
        )}
        {op.error && (
          <p role="alert" className="mt-3 text-destructive">
            {op.error}
          </p>
        )}
        {op.pending && (
          <p className="mt-3">
            This operation may already have completed.{" "}
            <button className={button} disabled={op.busy} onClick={op.retry}>
              Retry saved action
            </button>
          </p>
        )}
      </section>}
      {paidBill && <section role="status" className="rounded-2xl border border-primary/25 bg-primary/5 p-5">
        <h3 className="font-display text-xl font-bold text-primary">{receipt.data ? `Paid ${formatINR(receipt.data.totalAmount)}` : "Payment recorded"}</h3>
        {receipt.data?.payments?.map(payment => <p key={payment.id} className="mt-2 text-sm">{payment.method} · {formatINR(payment.amount)}</p>)}
        {receipt.isPending && <p className="mt-2 text-sm">Loading receipt…</p>}
        {receipt.isError && <button className={button} onClick={() => void receipt.refetch()}>Retry loading receipt</button>}
        {receipt.data && <PaymentReceipt key={paidBill.id} bill={receipt.data} initiallyOpen={paidBill.print} />}
        <button className={`${button} ml-2 mt-3 bg-card`} onClick={() => onTransferred("")}>Next table</button>
      </section>}
      {!review?.openBills.length && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No open bill for this selection.</p>}
      {review?.openBills.map((bill) => (
        <BillCard
          key={bill.id}
          bill={bill}
          restaurantId={restaurantId}
          employeeId={employeeId}
          refresh={refresh}
          billingOnly={billingOnly}
          onPaid={(id, print) => setPaidBill({ id, print })}
        />
      ))}
      {!!review?.unbilledActiveOrderCount && (
        <button
          className={button}
          onClick={() =>
            void op.run(`${base}/bill/open${groupId ? `?diningGroupId=${groupId}` : ""}`, {})
          }
        >
          Include current active orders in bill
        </button>
      )}
      <details className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer font-semibold">Recent settled bills</summary>
        {review?.recentSettlements.map((bill) => (
          <div key={bill.id} className="mt-3 rounded-xl border p-3">
            <p>
              {resolveBillNumber(bill)} · {formatINR(bill.totalAmount)} · {bill.paymentMethod} ·{" "}
              {bill.settledAtUtc && new Date(bill.settledAtUtc).toLocaleString()}
            </p>
            <PaymentReceipt bill={bill} />
          </div>
        ))}
      </details>
      {!billingOnly && <p className="text-xs text-muted-foreground">After a transfer, select the destination table to continue service.</p>}
    </div>
  );
}

function BillCard({
  bill,
  restaurantId,
  employeeId,
  refresh,
  billingOnly = false,
  onPaid,
}: {
  bill: TableBill;
  restaurantId: string;
  employeeId: string;
  refresh: () => Promise<unknown>;
  billingOnly?: boolean;
  onPaid: (id: string, print: boolean) => void;
}) {
  const allowed = bill.paymentMethods ?? ["Cash", "UPI", "Card"];
  const choices = allowed.length > 1 ? [...allowed, "Mixed"] : allowed;
  const [selectedMethod, setMethod] = useState(allowed[0]);
  const method = choices.includes(selectedMethod) ? selectedMethod : allowed[0];
  const [mixedAmounts, setMixedAmounts] = useState({ Cash: "", UPI: "", Card: "" });
  const [amount, setAmount] = useState("");
  const canPrint = useCanPrintBills();
  const [mode, setMode] = useState("amount");
  const [shares, setShares] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [preview, setPreview] = useState<TableBill[] | null>(null);
  const [splitRequest, setSplitRequest] = useState<Record<string, unknown> | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [upiRequest, setUpiQr] = useState<UpiQrResponseDto | null>(null);
  const [upiBusy, setUpiBusy] = useState(false);
  const [upiError, setUpiError] = useState("");
  const [leftoverBusy, setLeftoverBusy] = useState(false);
  const op = useFloorOperation(restaurantId, employeeId, `bill_${bill.id}`, refresh);
  const remaining = Math.max(0, bill.remainingAmount);
  const activeOrders = bill.orders.filter((o) => !["Cancelled", "Rejected"].includes(o.status));
  const activeItemCount = activeOrders
    .flatMap((o) => o.items)
    .filter((i) => !i.isCancelled)
    .reduce((sum, i) => sum + Math.max(0, i.quantity - (i.cancelledQuantity ?? 0)), 0);
  const paying = Number(amount || remaining);
  const mixedPayments = Object.entries(mixedAmounts)
    .filter(([name, value]) => allowed.includes(name) && Number(value) > 0)
    .map(([method, value]) => ({ method, amount: Number(value) }));
  const mixedTotal = Math.round(mixedPayments.reduce((sum, part) => sum + part.amount, 0) * 100) / 100;
  const mixedValid = mixedPayments.length >= 2 && mixedTotal === remaining &&
    Object.values(mixedAmounts).every(value => !value || /^\d+(\.\d{1,2})?$/.test(value));
  const valid =
    Number.isFinite(paying) &&
    paying > 0 &&
    paying <= remaining &&
    (!amount || /^\d+(\.\d{1,2})?$/.test(amount));
  const paymentValid = bill.canSettle && !op.busy && !op.pending &&
    (method === "Mixed" ? mixedValid : valid || bill.totalAmount === 0);
  const fullPayment = method === "Mixed" || paying >= remaining;

  async function recordPayment(print = false) {
    if (!paymentValid) return;
    const billNo = resolveBillNumber(bill);
    const completed = method === "Mixed"
      ? await op.run(`bills/${bill.id}/mixed-payments`, {
          payments: mixedPayments, expectedRevision: bill.revision, expectedRemaining: remaining,
        }, `Table ${bill.tableNumber} mixed payment (${billNo})`)
      : await op.run(`bills/${bill.id}/${bill.totalAmount === 0 ? "settle" : "payments"}`,
          bill.totalAmount === 0
            ? { expectedRevision: bill.revision, expectedTotal: 0, paymentMethod: method }
            : { amount: paying, method, expectedRevision: bill.revision, expectedRemaining: remaining },
          `Table ${bill.tableNumber} ${method} payment (${billNo})`);
    if (!completed) return;
    if (fullPayment) onPaid(bill.id, print && canPrint);
    setAmount("");
    setMixedAmounts({ Cash: "", UPI: "", Card: "" });
  }
  const upiQr = method === "UPI" && valid && !op.pending && !bill.settledAtUtc &&
    upiRequest?.billId === bill.id && upiRequest.amount === paying &&
    upiRequest.remainingBalance === remaining ? upiRequest : null;
  const items = bill.orders
    .filter((o) => !["Cancelled", "Rejected"].includes(o.status))
    .flatMap((o) => o.items)
    .filter(i => !i.isCancelled && i.quantity > (i.cancelledQuantity ?? 0))
    .map(i => ({ ...i, quantity: i.quantity - (i.cancelledQuantity ?? 0) }));
  async function showPreview() {
    setPreviewError("");
    setPreviewBusy(true);
    try {
      const allocated = items
        .filter((i) => (quantities[i.id] || 0) > 0)
        .map((i) => [i.id, quantities[i.id]]);
      const rest = items
        .filter((i) => i.quantity - (quantities[i.id] || 0) > 0)
        .map((i) => [i.id, i.quantity - (quantities[i.id] || 0)]);
      const request = {
        operationId: crypto.randomUUID(),
        expectedRevision: bill.revision,
        amounts: mode === "amount" ? shares.split(",").map((s) => Number(s.trim())) : null,
        items: mode === "items" ? [Object.fromEntries(allocated), Object.fromEntries(rest)] : null,
      };
      setPreview(
        await serviceDeskRequest<TableBill[]>(
          restaurantId,
          `bills/${bill.id}/split-preview`,
          request,
        ),
      );
      setSplitRequest(request);
    } catch (e) {
      setPreviewError(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setPreviewBusy(false);
    }
  }

  async function handleAddLeftoverContainer() {
    if (leftoverBusy || bill.settledAtUtc) return;
    setLeftoverBusy(true);
    try {
      await serviceDeskRequest(restaurantId, `parcel/bills/${bill.id}/leftover-packing`, {
        operationId: crypto.randomUUID(),
        containerCount: 1,
        containerCharge: 10
      });
      await refresh();
    } catch (e) {
      console.error("Failed to add leftover container charge:", e);
    } finally {
      setLeftoverBusy(false);
    }
  }

  async function handleFetchUpiQr() {
    setUpiQr(null);
    setUpiError("");
    setUpiBusy(true);
    try {
      const qr = await parcelApi.getBillUpiQr(restaurantId, bill.id, paying);
      if (qr.remainingBalance !== remaining || qr.amount !== paying) {
        await refresh();
        setUpiError("The bill balance changed. Review the amount and generate a new QR.");
        return;
      }
      setUpiQr(qr);
    } catch (e) {
      setUpiError(e instanceof Error ? e.message : "Could not generate the UPI QR.");
    } finally {
      setUpiBusy(false);
    }
  }

  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="font-display text-lg font-bold">
              Table {bill.tableNumber}
            </h4>
            {bill.groupLabel && (
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                Dining Group {bill.groupLabel}
              </span>
            )}
            <span className="rounded-full border border-border bg-secondary/60 px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground">
              {resolveBillNumber(bill)}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatShareDescription(bill.shareDescription) || "Dine-in"}
            {" · "}
            {activeOrders.length} order{activeOrders.length === 1 ? "" : "s"}
            {" · "}
            {activeItemCount} item{activeItemCount === 1 ? "" : "s"}
            {" · "}
            {bill.canSettle ? "Ready for settlement" : "Service in progress"}
          </p>
        </div>
      </header>
      <div className="grid items-start gap-6 p-5 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Bill items" className="min-w-0">
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm"><caption className="sr-only">Itemised bill for Table {bill.tableNumber}</caption>
              <thead className="bg-secondary/60 text-xs text-muted-foreground">
                <tr><th className="px-4 py-3 text-left font-medium">Item</th><th className="px-3 py-3 text-right font-medium">Qty</th><th className="px-3 py-3 text-right font-medium">Rate</th><th className="px-4 py-3 text-right font-medium">Amount</th></tr>
              </thead>
              <tbody>
                {bill.orders.map((order) => (
                  <React.Fragment key={order.id}>
                    <tr className="border-t border-border bg-secondary/20"><td colSpan={4} className="px-4 py-2 text-xs font-medium text-muted-foreground">Order #{String(order.orderNumber).padStart(4, "0")} · {order.status}</td></tr>
                    {order.items.map((item) => {
                      const cancelled = item.isCancelled || order.status === "Cancelled" || order.status === "Rejected";
                      const quantity = cancelled ? 0 : Math.max(0, item.quantity - (item.cancelledQuantity ?? 0));
                      return (
                        <tr key={item.id} className="border-t border-border/60">
                          <td className="px-4 py-3"><span className={cancelled ? "text-muted-foreground line-through" : "font-medium"}>{item.name}</span>{cancelled && <span className="mt-1 block text-xs text-destructive">Cancelled</span>}{item.isRefill && <span className="mt-1 block text-xs text-primary">Complimentary refill</span>}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{quantity}</td><td className="px-3 py-3 text-right tabular-nums">{formatINR(item.unitPrice)}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINR(item.unitPrice * quantity)}</td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto mt-5 grid max-w-sm grid-cols-2 gap-y-3 text-sm">
            <dt className="text-muted-foreground">Subtotal</dt><dd className="text-right tabular-nums">{formatINR(bill.subtotal)}</dd>
            {invoiceTaxes(bill).map(([label, value]) => <React.Fragment key={label}>
              <dt className="text-muted-foreground">{label}</dt><dd className="text-right tabular-nums">{formatINR(value)}</dd>
            </React.Fragment>)}
            {!!bill.discount && <><dt className="text-muted-foreground">Discount</dt><dd className="text-right tabular-nums">−{formatINR(bill.discount)}</dd></>}
            {!!bill.packagingCharge && <><dt className="text-muted-foreground">Packaging</dt><dd className="text-right">{formatINR(bill.packagingCharge)}</dd></>}
            {!!bill.leftoverPackingCharge && <><dt className="text-muted-foreground">Leftover containers</dt><dd className="text-right">{formatINR(bill.leftoverPackingCharge)}</dd></>}
            {typeof bill.roundOff === "number" && Math.abs(bill.roundOff) >= 0.01 && (
              <>
                <dt className="text-muted-foreground">Round-off</dt>
                <dd className="text-right tabular-nums">{bill.roundOff > 0 ? "+" : "−"}{formatINR(Math.abs(bill.roundOff))}</dd>
              </>
            )}
            <dt className="border-t pt-3 font-semibold">Bill total</dt><dd className="border-t pt-3 text-right text-xl font-bold tabular-nums">{formatINR(bill.totalAmount)}</dd>
          </dl>
        </section>
        <section aria-label="Payment" className="rounded-2xl border border-border bg-secondary/15 p-4 space-y-3 xl:sticky xl:top-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-card px-4 py-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Balance due</p>
              <p className="font-display text-2xl font-bold tabular-nums">{formatINR(remaining)}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-muted-foreground">Paid <strong className="text-primary">{formatINR(bill.paidAmount)}</strong></p>
              {!bill.settledAtUtc && (
                <button
                  type="button"
                  className="mt-1 cursor-pointer rounded-full border border-primary/35 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={leftoverBusy || op.busy || !!op.pending}
                  onClick={handleAddLeftoverContainer}
                >
                  {leftoverBusy ? "Adding..." : "+ Container (₹10)"}
                </button>
              )}
            </div>
          </div>
      {!!bill.packagingCharge && bill.packagingCharge > 0 && (
        <p className="text-xs text-muted-foreground">Packaging charge: {formatINR(bill.packagingCharge)}</p>
      )}
      {!!bill.leftoverPackingCharge && bill.leftoverPackingCharge > 0 && (
        <p className="text-xs text-muted-foreground">Leftover containers: {formatINR(bill.leftoverPackingCharge)}</p>
      )}
      {bill.payments?.map((p) => (
        <p key={p.id} className="text-sm mt-1">
          {p.method} {formatINR(p.amount)} · {new Date(p.collectedAtUtc).toLocaleString()}
        </p>
      ))}
      {!bill.canSettle && (
        <p className="mt-2 text-sm text-warning font-medium">Serve all chargeable food before payment or splitting.</p>
      )}
      {canPrint && remaining > 0 && !bill.settledAtUtc && (
        <UnpaidBillPreview restaurantId={restaurantId} bill={bill} label={allowed.includes("UPI") ? "Print Bill (UPI QR)" : "Print Bill"} defaultIncludeUpiQr={allowed.includes("UPI")} primary />
      )}
      <div className="mt-2 flex flex-wrap gap-2 items-end">
        <fieldset className="w-full">
          <legend className="mb-2 text-xs font-semibold text-muted-foreground">Payment method</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {choices.map((paymentMethod) => (
              <button key={paymentMethod} type="button" aria-pressed={method === paymentMethod}
                onClick={() => { setMethod(paymentMethod); }}
                className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${method === paymentMethod ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary/50"}`}>
                {paymentMethod}
              </button>
            ))}
          </div>
        </fieldset>
        {method === "Mixed" ? (
          <div className="w-full space-y-3">
            {Object.entries(mixedAmounts).filter(([name]) => allowed.includes(name)).map(([paymentMethod, value]) => (
              <label key={paymentMethod} className="flex items-center justify-between gap-3 text-sm">
                {paymentMethod}
                <input aria-label={`${paymentMethod} amount`} type="number" min="0" step="0.01"
                  className={`${input} w-36`} value={value} placeholder="0.00"
                  disabled={op.busy || !!op.pending}
                  onChange={event => {
                    setMixedAmounts(current => ({ ...current, [paymentMethod]: event.target.value }));

                  }} />
              </label>
            ))}
            {allowed.includes("Cash") && allowed.includes("UPI") && Number(mixedAmounts.Cash) > 0 && Number(mixedAmounts.Cash) < remaining && !mixedAmounts.UPI && !mixedAmounts.Card && (
              <button type="button" className="text-xs font-semibold text-primary"
                onClick={() => {
                  setMixedAmounts(current => ({ ...current, UPI: (remaining - Number(current.Cash)).toFixed(2), Card: "" }));

                }}>
                Remaining {formatINR(remaining - Number(mixedAmounts.Cash))} by UPI
              </button>
            )}
            <p className="flex justify-between border-t pt-3 text-sm"><span>Total entered</span><strong>{formatINR(mixedTotal)}</strong></p>
            {mixedTotal !== remaining && <p className="text-xs text-warning">{mixedTotal < remaining ? `Add ${formatINR(remaining - mixedTotal)} to complete payment.` : `Reduce the amounts by ${formatINR(mixedTotal - remaining)}.`}</p>}
          </div>
        ) : <label className="grid text-sm">
          Amount collected
          <input
            aria-label={`Payment amount for Table ${bill.tableNumber} ${resolveBillNumber(bill)}`}
            className={input}
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            placeholder={remaining.toFixed(2)}
            onChange={(e) => {
              setAmount(e.target.value);

            }}
          />
        </label>}
        {method !== "Mixed" && remaining > 0 && !amount && (
          <button
            type="button"
            className="rounded-full border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-secondary"
            onClick={() => {
              setAmount(remaining.toFixed(2));

            }}
          >
            Fill Full ({formatINR(remaining)})
          </button>
        )}
        <div className="w-full space-y-2 pt-1">
          <button type="button" className={`${button} cursor-pointer disabled:cursor-not-allowed w-full bg-primary text-primary-foreground hover:bg-primary/90`}
            disabled={!paymentValid} onClick={() => void recordPayment()}>
            {op.busy ? "Saving payment…" : fullPayment ? "Mark as Paid" : "Record partial payment"}
          </button>
          {canPrint && fullPayment && <button type="button" className={`${button} cursor-pointer disabled:cursor-not-allowed w-full border-primary bg-card text-primary hover:bg-primary/5`}
            disabled={!paymentValid} onClick={() => void recordPayment(true)}>
            Paid & Print Receipt
          </button>}
        </div>
        {method === "UPI" && remaining > 0 && (
          <button
            type="button"
            className="rounded-full border border-primary/30 bg-primary/10 text-primary px-3 py-2 text-sm font-semibold hover:bg-primary/10"
            disabled={upiBusy || !valid || !!op.pending}
            onClick={handleFetchUpiQr}
          >
            {upiBusy ? "Loading QR..." : "Dynamic UPI QR"}
          </button>
        )}
      </div>
      {method === "UPI" && upiError && <p role="alert" className="mt-2 text-sm text-destructive">{upiError}</p>}
      {upiQr && (
        <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-2">
          <div className="flex justify-between items-center">
            <h5 className="font-bold text-sm text-primary">Dynamic UPI QR Payment</h5>
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground font-bold"
              onClick={() => setUpiQr(null)}
            >
              ✕ Close
            </button>
          </div>
          <div className="text-xs space-y-1">
            <p><strong>Payee:</strong> {upiQr.payeeName} ({upiQr.payeeVpa})</p>
            <p><strong>Amount:</strong> {formatINR(upiQr.amount)}</p>
            <p><strong>Reference:</strong> {upiQr.reference}</p>
          </div>
          <div className="w-fit rounded-lg border bg-white">
            <QRCodeSVG value={upiQr.upiUri} size={160} marginSize={4} title="Scan to pay with UPI" />
          </div>
          <div className="flex gap-2 pt-1">
            <a
              href={upiQr.upiUri}
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-purple-600 text-white px-4 py-1.5 text-xs font-bold hover:bg-purple-700"
            >
              Open UPI App
            </a>
            <button
              type="button"
              className="rounded-full border px-4 py-1.5 text-xs font-semibold"
              onClick={() => {
                setUpiQr(null);
                void recordPayment();
              }}
            >
              Confirm Received
            </button>
          </div>
        </div>
      )}
      {!bill.parentBillId && bill.paidAmount === 0 && !billingOnly && (
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold">Split this bill</summary>
          <label className="mt-2 grid text-sm">
            Split type
            <select
              className={input}
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                setPreview(null);
              }}
            >
              <option value="amount">Guest amounts</option>
              <option value="items">Items / quantities (two bills)</option>
            </select>
          </label>
          {mode === "amount" ? (
            <label className="mt-2 grid text-sm">
              Guest amounts, separated by commas
              <input
                className={input}
                value={shares}
                placeholder="50.00, 55.00"
                onChange={(e) => {
                  setShares(e.target.value);
                  setPreview(null);
                }}
              />
            </label>
          ) : (
            <div className="mt-2">
              {items.map((i) => (
                <label key={i.id} className="mb-2 flex items-center justify-between gap-2 text-sm">
                  {i.name} · {i.quantity} ordered · quantity for first bill
                  <input
                    className={`${input} w-20`}
                    type="number"
                    min="0"
                    max={i.quantity}
                    step="1"
                    value={quantities[i.id] || 0}
                    onChange={(e) => {
                      setQuantities((v) => ({ ...v, [i.id]: Number(e.target.value) }));
                      setPreview(null);
                    }}
                  />
                </label>
              ))}
              <p className="text-xs">
                Unselected quantities go to the second bill. Original kitchen orders stay intact.
              </p>
            </div>
          )}
          <button
            className={`${button} mt-2`}
            disabled={!bill.canSettle || op.busy || !!op.pending || previewBusy}
            onClick={() => void showPreview()}
          >
            Preview split
          </button>
          {previewError && <p role="alert">{previewError}</p>}
          {preview && (
            <div className="mt-2 rounded-xl bg-secondary p-3">
              {preview.map((b, n) => (
                <p key={b.id}>
                  Share {n + 1}: {formatINR(b.totalAmount)} (tax {formatINR(b.tax)})
                </p>
              ))}
              <button
                className={button}
                disabled={op.busy || !!op.pending}
                onClick={async () => {
                  if (splitRequest) await op.run(`bills/${bill.id}/split`, splitRequest, `Split ${resolveBillNumber(bill)}`);
                  setPreview(null);
                }}
              >
                Confirm split
              </button>
            </div>
          )}
        </details>
      )}
      {op.error && (
        <p role="alert" className="mt-2 text-destructive">
          {op.error}
        </p>
      )}
      {op.pending && (
        <div className="mt-2">
          <p>Result may already be recorded. Retry the original saved action.</p>
          <button className={button} disabled={op.busy} onClick={op.retry}>
            Retry saved bill action
          </button>
          <a
            href="/auth"
            className="ml-3 underline"
            onClick={() => localStorage.removeItem("tablo_token")}
          >
            Sign in again
          </a>
        </div>
      )}
        </section>
      </div>
    </article>
  );
}

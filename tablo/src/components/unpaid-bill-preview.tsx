import { invoiceDetails, invoiceTaxes } from "@/services/receipt-print";
import { Fragment, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { AlertTriangle, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatINR } from "@/lib/mock-data";
import { parcelApi } from "@/services/parcel";
import {
  cleanBillDetail,
  customerBillHtml,
  formatBillTimestampIst,
  formatShareDescription,
  getChargeableBillOrders,
  isGuidLike,
  resolveBillNumber,
  resolveBillRoundOff,
} from "@/services/receipt-print";
import { getTableBillById, type TableBill } from "@/services/service-desk";
import { useCanPrintBills } from "@/hooks/use-auth";

type PrintPaperSize = "58mm" | "80mm" | "A4";

function printHtmlViaIframe(html: string, existingFrame: HTMLIFrameElement | null): Promise<HTMLIFrameElement> {
  return new Promise((resolve, reject) => {
    try {
      if (existingFrame && existingFrame.parentNode) {
        existingFrame.parentNode.removeChild(existingFrame);
      }
      const iframe = document.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.title = "Print customer bill frame";
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "1px";
      iframe.style.height = "1px";
      iframe.style.opacity = "0";
      iframe.style.pointerEvents = "none";
      iframe.style.border = "0";

      let triggered = false;
      const triggerPrint = () => {
        if (triggered) return;
        triggered = true;
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          resolve(iframe);
        } catch (err) {
          reject(err);
        }
      };

      iframe.onload = () => setTimeout(triggerPrint, 60);
      iframe.srcdoc = html;
      document.body.appendChild(iframe);
      setTimeout(triggerPrint, 350);
    } catch (err) {
      reject(err);
    }
  });
}

export function UnpaidBillPreview({
  restaurantId,
  bill,
  label,
  primary = false,
  defaultIncludeUpiQr = false,
  onContinue,
}: {
  restaurantId: string;
  bill: TableBill;
  label?: string;
  primary?: boolean;
  defaultIncludeUpiQr?: boolean;
  onContinue?: () => void;
}) {
  const queryClient = useQueryClient();
  const canPrint = useCanPrintBills();
  const [open, setOpen] = useState(false);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>("80mm");
  const upiAllowed = !bill.paymentMethods || bill.paymentMethods.includes("UPI");
  const [wantsQr, setIncludeUpiQr] = useState(defaultIncludeUpiQr);
  const includeUpiQr = upiAllowed && wantsQr;
  const [liveBill, setLiveBill] = useState<TableBill>(bill);
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);
  const qrPreviewSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setLiveBill(bill);
  }, [bill]);

  useEffect(() => {
    return () => {
      if (printFrameRef.current?.parentNode) {
        printFrameRef.current.parentNode.removeChild(printFrameRef.current);
      }
    };
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setLiveBill(bill);
      setIncludeUpiQr(defaultIncludeUpiQr);
      setStaleNotice(null);
    }
  };

  const billQuery = useQuery({
    queryKey: ["unpaid-bill-live", restaurantId, bill.id, open],
    queryFn: () => getTableBillById(restaurantId, bill.id),
    enabled: open,
    retry: false,
    gcTime: 0,
  });

  useEffect(() => {
    if (open && billQuery.data) {
      setLiveBill(billQuery.data);
    }
  }, [open, billQuery.data]);

  const activeBill = liveBill;
  const {
    data: qrData,
    isFetching: qrFetching,
    isError: qrError,
    error: qrErrObj,
  } = useQuery({
    queryKey: ["unpaid-bill-upi", restaurantId, activeBill.id, activeBill.revision, activeBill.remainingAmount],
    queryFn: () => parcelApi.getBillUpiQr(restaurantId, activeBill.id),
    enabled: open && canPrint && includeUpiQr && activeBill.remainingAmount > 0 && activeBill.status !== "Settled",
    retry: false,
    gcTime: 0,
  });

  const validQr =
    canPrint &&
    includeUpiQr &&
    !qrFetching &&
    !qrError &&
    qrData?.billId === activeBill.id &&
    Number(qrData.amount) === Number(activeBill.remainingAmount) &&
    Number(qrData.remainingBalance) === Number(activeBill.remainingAmount)
      ? qrData
      : undefined;

  const balanceMismatch =
    includeUpiQr &&
    !qrFetching &&
    !qrError &&
    qrData &&
    (Number(qrData.amount) !== Number(activeBill.remainingAmount) ||
      Number(qrData.remainingBalance) !== Number(activeBill.remainingAmount));

  useEffect(() => {
    if (validQr && qrPreviewSectionRef.current) {
      qrPreviewSectionRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [validQr?.upiUri]);

  const handlePrint = async () => {
    if (!canPrint || printing) return;
    setPrinting(true);
    setStaleNotice(null);
    try {
      const freshBill = await getTableBillById(restaurantId, activeBill.id);

      if (freshBill.status === "Settled" || freshBill.remainingAmount <= 0) {
        setLiveBill(freshBill);
        queryClient.invalidateQueries({ queryKey: ["tableBill", restaurantId] });
        const msg = "This bill is already settled and no longer has an unpaid balance.";
        setStaleNotice(msg);
        toast.error(msg);
        return;
      }

      const balanceChanged =
        Number(freshBill.remainingAmount) !== Number(activeBill.remainingAmount) ||
        freshBill.revision !== activeBill.revision ||
        Number(freshBill.totalAmount) !== Number(activeBill.totalAmount);

      if (balanceChanged) {
        setLiveBill(freshBill);
        queryClient.invalidateQueries({ queryKey: ["tableBill", restaurantId] });
        queryClient.invalidateQueries({ queryKey: ["unpaid-bill-upi", restaurantId, freshBill.id] });
        const msg = `Bill balance updated from ${formatINR(activeBill.remainingAmount)} to ${formatINR(freshBill.remainingAmount)}. Preview updated—review before printing.`;
        setStaleNotice(msg);
        toast.warning(msg);
        return;
      }

      let printQr: typeof validQr | undefined;
      let shouldPrintQr = false;
      if (includeUpiQr) {
        try {
          const freshQr = await parcelApi.getBillUpiQr(restaurantId, freshBill.id);
          if (
            freshQr.billId !== freshBill.id ||
            Number(freshQr.amount) !== Number(freshBill.remainingAmount) ||
            Number(freshQr.remainingBalance) !== Number(freshBill.remainingAmount)
          ) {
            setLiveBill(freshBill);
            queryClient.invalidateQueries({ queryKey: ["tableBill", restaurantId] });
            queryClient.invalidateQueries({ queryKey: ["unpaid-bill-upi", restaurantId, freshBill.id] });
            const msg = `UPI balance changed to ${formatINR(freshQr.remainingBalance)}. Preview updated—review before printing.`;
            setStaleNotice(msg);
            toast.warning(msg);
            return;
          }
          printQr = freshQr;
          shouldPrintQr = true;
        } catch (qrFetchErr: any) {
          // UPI is unavailable; ordinary bill printing remains available without a QR.
          shouldPrintQr = false;
          toast.info(qrFetchErr?.message || "UPI QR is unavailable; printing ordinary bill without QR.");
        }
      }

      const resolvedNumber = resolveBillNumber(freshBill);
      const safeRef =
        printQr?.reference && !isGuidLike(printQr.reference) ? printQr.reference : resolvedNumber;
      const html = customerBillHtml(freshBill, {
        paperWidth: paperSize,
        includeUpiQr: shouldPrintQr,
        upiUri: printQr?.upiUri,
        payeeName: printQr?.payeeName,
        payeeVpa: printQr?.payeeVpa,
        upiReference: safeRef,
      });

      printFrameRef.current = await printHtmlViaIframe(html, printFrameRef.current);
    } catch (err: any) {
      const msg =
        err?.message ||
        (includeUpiQr
          ? "Could not verify the current balance or UPI QR. You can uncheck UPI QR to print without it."
          : "Could not verify the bill before printing.");
      setStaleNotice(msg);
      toast.error(msg);
    } finally {
      setPrinting(false);
    }
  };

  const restaurantName = cleanBillDetail(activeBill.restaurantName);
  const restaurantAddress = cleanBillDetail(activeBill.restaurantAddress);
  const restaurantPhone = cleanBillDetail(activeBill.restaurantContactPhone);
  const restaurantEmail = cleanBillDetail(activeBill.restaurantContactEmail);
  const restaurantGstin = cleanBillDetail(activeBill.restaurantGstin);
  const billNumber = resolveBillNumber(activeBill);
  const billTimestamp = formatBillTimestampIst(activeBill.createdAtUtc);
  const groupLabel = cleanBillDetail(activeBill.groupLabel);
  const chargeableOrders = getChargeableBillOrders(activeBill);
  const roundOff = resolveBillRoundOff(activeBill);
  const totalPaid = activeBill.paidAmount ?? (activeBill.payments || []).reduce((s, p) => s + p.amount, 0);
  const remaining = activeBill.remainingAmount ?? Math.max(0, activeBill.totalAmount - totalPaid);

  const previewPaperClass =
    paperSize === "58mm"
      ? "mx-auto w-full max-w-[240px] text-[11px] leading-snug"
      : paperSize === "80mm"
        ? "mx-auto w-full max-w-[330px] text-xs leading-relaxed"
        : "mx-auto w-full max-w-[660px] text-sm leading-relaxed";

  return (
    <>
      <button
        type="button"
        className={
          primary
            ? "w-full rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            : "float-right rounded-full border px-3 py-1 text-sm hover:bg-secondary transition"
        }
        onClick={() => handleOpenChange(true)}
      >
        {label || (canPrint ? "Print Bill" : "Preview bill")}
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col gap-4 overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-2 pr-8 shrink-0">
            <div>
              <DialogTitle>{canPrint ? "Bill Print Preview" : activeBill.canSettle ? "Customer Bill Preview" : "Bill Estimate Preview"}</DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {billNumber}
                {activeBill.tableNumber ? ` · Table ${activeBill.tableNumber}` : ""}
                {groupLabel ? ` · Dining Group ${groupLabel}` : ""}
              </p>
            </div>
          </div>

          {canPrint && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/30 p-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Paper size">
                <span className="text-xs font-medium text-muted-foreground mr-1">Paper size:</span>
                {(
                  [
                    { id: "58mm", label: "58 mm" },
                    { id: "80mm", label: "80 mm" },
                    { id: "A4", label: "A4" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={paperSize === option.id}
                    onClick={() => setPaperSize(option.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      paperSize === option.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:border-primary/50"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={!upiAllowed}
                  checked={includeUpiQr}
                  onChange={(e) => {
                    setIncludeUpiQr(e.target.checked);
                    setStaleNotice(null);
                  }}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Include UPI payment QR</span>
              </label>
            </div>
          )}

          {staleNotice && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive shrink-0">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{staleNotice}</span>
            </div>
          )}

          {includeUpiQr && qrFetching && (
            <p role="status" className="text-xs text-muted-foreground flex items-center gap-1.5 shrink-0">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading dynamic UPI QR for {formatINR(remaining)}…
            </p>
          )}

          {includeUpiQr && qrError && (
            <div role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 shrink-0">
              {qrErrObj instanceof Error && qrErrObj.message
                ? `${qrErrObj.message} You can still print the bill normally without a UPI QR.`
                : "UPI payment QR is currently unavailable for this bill. You can still print the bill normally without a UPI QR."}
            </div>
          )}

          {balanceMismatch && (
            <p role="alert" className="text-xs text-destructive shrink-0">
              The bill balance changed. Click Print Bill or reopen to refresh the authoritative balance before printing.
            </p>
          )}

          <div className="flex-1 overflow-y-auto rounded-xl border border-border bg-muted/40 p-3 sm:p-5">
            <div
              data-testid="bill-print-preview"
              data-paper-size={paperSize}
              className={`rounded-lg border border-border bg-white text-slate-900 shadow-sm p-4 sm:p-5 ${previewPaperClass}`}
            >
              <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3 space-y-1">
                {restaurantName && <h3 className="font-bold text-base sm:text-lg text-slate-900">{restaurantName}</h3>}
                {restaurantAddress && <p className="text-slate-600">{restaurantAddress}</p>}
                {(restaurantPhone || restaurantEmail) && (
                  <p className="text-slate-600">
                    {[restaurantPhone ? `Tel: ${restaurantPhone}` : "", restaurantEmail].filter(Boolean).join(" · ")}
                  </p>
                )}
                {invoiceDetails(activeBill).map((line,i) => <p key={i} className="break-words">{line}</p>)}
                {restaurantGstin && <p className="text-slate-700 font-medium">GSTIN: {restaurantGstin}</p>}
                <p className="inline-block rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-700">
                  {activeBill.canSettle ? "CUSTOMER BILL" : "BILL ESTIMATE"}
                </p>
              </div>

              <div className={`grid gap-1 border-b border-dashed border-slate-300 pb-2.5 mb-3 ${paperSize === "A4" ? "sm:grid-cols-2" : "grid-cols-1"}`}>
                <div><span className="font-semibold">Bill No:</span> {billNumber}</div>
                <div><span className="font-semibold">Bill Date:</span> {billTimestamp}</div>
                {activeBill.tableNumber ? (
                  <div><span className="font-semibold">Table:</span> Table {activeBill.tableNumber}</div>
                ) : null}
                {groupLabel ? (
                  <div><span className="font-semibold">Dining Group:</span> Group {groupLabel}</div>
                ) : null}
                {activeBill.shareDescription && (
                  <div className="sm:col-span-2 text-blue-700 font-medium">{formatShareDescription(activeBill.shareDescription)}</div>
                )}
              </div>

              {chargeableOrders.length > 0 ? (
                <table className="w-full border-collapse mb-3">
                  <thead>
                    <tr className="border-b border-slate-300 text-left text-slate-600">
                      <th className="py-1.5 pr-2 font-semibold">Item</th>
                      <th className="py-1.5 px-1 text-right font-semibold">Qty</th>
                      <th className="py-1.5 px-1 text-right font-semibold">Rate</th>
                      <th className="py-1.5 pl-1 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chargeableOrders.map((order) => (
                      <Fragment key={order.id}>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <td colSpan={4} className="py-1 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            ORD-{String(order.orderNumber).padStart(4, "0")}
                          </td>
                        </tr>
                        {order.items.map((item) => (
                          <tr key={item.id} className="border-b border-slate-100">
                            <td className="py-1.5 pr-2">
                              {item.name}
                              {item.isRefill && <span className="ml-1 text-[10px] text-slate-500">(Refill)</span>}
                            </td>
                            <td className="py-1.5 px-1 text-right tabular-nums">{item.quantity}</td>
                            <td className="py-1.5 px-1 text-right tabular-nums">{formatINR(item.unitPrice)}</td>
                            <td className="py-1.5 pl-1 text-right font-medium tabular-nums">{formatINR(item.lineTotal)}</td>
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-center text-slate-500 py-2 mb-3">Split bill allocation summary</p>
              )}

              <div className="space-y-1 border-t border-dashed border-slate-300 pt-2.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">{activeBill.taxInclusive ? "Subtotal before tax" : "Subtotal"}</span>
                  <span className="tabular-nums">{formatINR(activeBill.subtotal)}</span>
                </div>
                {activeBill.discount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Discount</span>
                    <span className="tabular-nums">-{formatINR(activeBill.discount)}</span>
                  </div>
                )}
                {activeBill.tax > 0 && invoiceTaxes(activeBill).map(([name,value]) => (
                  <div key={name} className="flex justify-between">
                    <span className="text-slate-600">{name}</span>
                    <span className="tabular-nums">{formatINR(value)}</span>
                  </div>
                ))}
                {(activeBill.packagingCharge || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Packaging Charges</span>
                    <span className="tabular-nums">{formatINR(activeBill.packagingCharge || 0)}</span>
                  </div>
                )}
                {(activeBill.leftoverPackingCharge || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Leftover Containers</span>
                    <span className="tabular-nums">{formatINR(activeBill.leftoverPackingCharge || 0)}</span>
                  </div>
                )}
                {Math.abs(roundOff) >= 0.01 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Round-off</span>
                    <span className="tabular-nums">
                      {roundOff > 0 ? "+" : "-"}
                      {formatINR(Math.abs(roundOff))}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-y border-slate-900 py-1.5 font-bold text-slate-950">
                  <span>Total Amount</span>
                  <span className="tabular-nums">{formatINR(activeBill.totalAmount)}</span>
                </div>
              </div>

              {totalPaid > 0 && (
                <div className="mt-2.5 space-y-1 border-b border-dashed border-slate-300 pb-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Payments Received</p>
                  {(activeBill.payments || []).map((p) => (
                    <div key={p.id} className="flex justify-between text-slate-700">
                      <span>{p.method}</span>
                      <span className="tabular-nums">{formatINR(p.amount)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>Total Paid</span>
                    <span className="tabular-nums">{formatINR(totalPaid)}</span>
                  </div>
                </div>
              )}

              <div className="mt-2 flex justify-between rounded bg-slate-100 px-2.5 py-2 font-bold text-slate-950">
                <span>Remaining Balance</span>
                <span className="tabular-nums">{formatINR(remaining)}</span>
              </div>

              {validQr && (
                <section ref={qrPreviewSectionRef} className="mt-4 space-y-2 rounded-lg border border-dashed border-slate-400 p-3 text-center">
                  <p className="font-bold text-slate-900">Pay {formatINR(validQr.amount)} with UPI</p>
                  <div className="flex justify-center py-1">
                    <QRCodeSVG value={validQr.upiUri} size={paperSize === "58mm" ? 130 : 160} marginSize={2} title="Scan to pay this bill with UPI" />
                  </div>
                  <p className="text-slate-700">
                    <span className="font-semibold">Payee:</span> {validQr.payeeName}
                  </p>
                  <p className="text-slate-700">
                    <span className="font-semibold">UPI ID:</span> {validQr.payeeVpa}
                  </p>
                  <p className="break-all text-[10px] text-slate-500">Reference: {validQr.reference}</p>
                </section>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="rounded-full border border-border px-4 py-2 text-sm font-medium hover:bg-secondary"
            >
              Close
            </button>
            {canPrint && onContinue && (
              <button
                type="button"
                onClick={() => {
                  handleOpenChange(false);
                  onContinue();
                }}
                className="rounded-full border border-primary px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/5"
              >
                Continue to payment
              </button>
            )}
            {canPrint && (
              <button
                type="button"
                onClick={handlePrint}
                disabled={printing || billQuery.isFetching || (includeUpiQr && qrFetching)}
                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {printing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                Print Bill
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

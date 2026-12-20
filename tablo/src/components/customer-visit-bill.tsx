import type { TableBill } from "@/services/service-desk";
import { formatINR } from "@/lib/mock-data";
import { googleReviewLink } from "@/lib/google-review-link";

export function CustomerVisitBill({
  bills,
  googleReviewUrl,
}: {
  bills: TableBill[];
  googleReviewUrl?: string | null;
}) {
  const reviewUrl = googleReviewLink(googleReviewUrl);
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <h2 className="font-display text-xl font-bold">Your bill</h2>
      {!bills.length && (
        <p className="text-sm text-muted-foreground">
          Your bill will appear after your first order.
        </p>
      )}
      {bills.map((bill) => (
        <div key={bill.id} className="space-y-3">
          <p className="text-sm font-semibold">
            Table {bill.tableNumber}
            {bill.groupLabel ? ` · Dining Group ${bill.groupLabel}` : ""} ·{" "}
            {bill.status === "Settled" ? "Paid" : "Payment pending"}
          </p>
          {bill.orders
            .filter((order) => !["Cancelled", "Rejected"].includes(order.status))
            .flatMap((order) =>
              order.items
                .filter((item) => !item.isCancelled)
                .map((item) => {
                  const quantity = Math.max(0, item.quantity - (item.cancelledQuantity ?? 0));
                  return (
                    <div key={item.id} className="flex justify-between gap-3 text-sm">
                      <span>
                        {quantity} × {item.name}
                      </span>
                      <span>{formatINR(quantity * item.unitPrice)}</span>
                    </div>
                  );
                }),
            )}
          <dl className="grid grid-cols-2 gap-2 border-t pt-3 text-sm">
            <dt>Subtotal</dt>
            <dd className="text-right">{formatINR(bill.subtotal)}</dd>
            <dt>Tax</dt>
            <dd className="text-right">{formatINR(bill.tax)}</dd>
            {!!bill.discount && (
              <>
                <dt>Discount</dt>
                <dd className="text-right">−{formatINR(bill.discount)}</dd>
              </>
            )}
            {!!bill.packagingCharge && (
              <>
                <dt>Packaging</dt>
                <dd className="text-right">{formatINR(bill.packagingCharge)}</dd>
              </>
            )}
            {!!bill.leftoverPackingCharge && (
              <>
                <dt>Containers</dt>
                <dd className="text-right">{formatINR(bill.leftoverPackingCharge)}</dd>
              </>
            )}
            <dt className="font-bold">Total</dt>
            <dd className="text-right font-bold">{formatINR(bill.totalAmount)}</dd>
            <dt>Paid</dt>
            <dd className="text-right">{formatINR(bill.paidAmount)}</dd>
            <dt className="font-bold">Balance due</dt>
            <dd className="text-right font-bold">{formatINR(bill.remainingAmount)}</dd>
          </dl>
        </div>
      ))}
      {bills.length > 0 && reviewUrl && (
        <div className="border-t pt-4">
          <a
            href={reviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-full border bg-background px-5 py-3 text-sm font-semibold text-primary"
          >
            Review us on Google
          </a>
          <p className="mt-2 text-xs text-muted-foreground">
            Optional · Opens Google in a new tab. Your Google review is separate from feedback
            shared with this restaurant.
          </p>
        </div>
      )}
    </section>
  );
}

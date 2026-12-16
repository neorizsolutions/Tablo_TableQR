import { CancellationOutcomeField, type CancellationOutcome } from "./cancellation-outcome";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Order } from "@/types";
import { apiClient } from "@/services/apiClient";

const base = (restaurantId: string) => "/restaurants/" + restaurantId + "/cancellations";
const input = "w-full rounded-xl border bg-background p-3 text-sm text-foreground";

export function CancellationPreference({
  checked,
  change,
}: {
  checked: boolean;
  change: (value: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        type="checkbox"
        className="mt-1"
        checked={checked}
        onChange={(e) => change(e.target.checked)}
      />
      <span>
        <strong>Manager review for cancellations</strong>
        <span className="mt-1 block text-xs text-muted-foreground">
          For new dine-in orders, customers can request cancellation before preparation. After
          acceptance, staff need an admin or owner to approve whole-order cancellations. Pending
          requests pause kitchen changes.
        </span>
      </span>
    </label>
  );
}

export function CancellationSettings({ restaurantId }: { restaurantId: string }) {
  const client = useQueryClient();
  const key = ["cancellation-settings", restaurantId];
  const url = base(restaurantId) + "/settings";
  const query = useQuery({ queryKey: key, queryFn: () => apiClient<{ enabled: boolean }>(url) });
  const save = useMutation({
    mutationFn: (enabled: boolean) =>
      apiClient<{ enabled: boolean }>(url, { method: "PUT", body: JSON.stringify({ enabled }) }),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      toast.success("Cancellation settings saved for new orders");
    },
    onError: (error) => toast.error(error.message),
  });
  if (!query.data)
    return query.isError ? <p role="alert">Could not load cancellation settings.</p> : null;
  return (
    <fieldset disabled={save.isPending} className="border-t pt-4">
      <CancellationPreference checked={query.data.enabled} change={save.mutate} />
    </fieldset>
  );
}

export function CustomerCancellation({
  order,
  request,
}: {
  order: Order;
  request: (order: Order, reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const send = useMutation({ mutationFn: () => request(order, reason.trim()) });
  if (!order.cancellationReview || ["rejected", "cancelled", "served"].includes(order.status))
    return null;
  if (order.cancellationRequestId)
    return (
      <p role="status" className="mt-3 rounded-xl border bg-card p-3 text-sm text-foreground">
        Cancellation awaiting manager review. Order #{order.order_number} remains on the bill until
        approved.
      </p>
    );
  if (order.customerCancellation === false)
    return (
      <p role="status" className="mt-3 text-sm">
        The cancellation was declined. Please speak to your waiter.
      </p>
    );
  if (!["placed", "accepted"].includes(order.status)) return null;
  return (
    <details className="mt-4 rounded-2xl border bg-card p-4 text-left text-sm text-foreground">
      <summary className="cursor-pointer font-semibold">
        Request cancellation of order #{order.order_number}
      </summary>
      <p className="my-2 text-muted-foreground">
        This covers the entire order for your party. A manager will review it.
      </p>
      <input
        className={input}
        maxLength={400}
        aria-label="Reason for cancellation"
        placeholder="Why would you like to cancel?"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <button
        type="button"
        className="mt-2 rounded-xl bg-destructive px-4 py-2 font-semibold text-destructive-foreground disabled:opacity-50"
        disabled={!reason.trim() || send.isPending || send.isSuccess}
        onClick={() => send.mutate()}
      >
        {send.isSuccess ? "Request sent" : send.isPending ? "Sending…" : "Send request"}
      </button>
      {send.isError && <p role="alert">{send.error.message}</p>}
    </details>
  );
}

function Decision({ order, restaurantId }: { order: Order; restaurantId: string }) {
  const [declining, setDeclining] = useState(false);
  const [outcome, setOutcome] = useState<CancellationOutcome | "">("");
  const [reason, setReason] = useState("");
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (approve: boolean) =>
      apiClient("/orders/" + order.id + "/status", {
        method: "PATCH",
        body: JSON.stringify({
          restaurantId,
          status: approve ? "Cancelled" : "DeclineCancellation",
          cancellationOutcome: approve ? outcome : undefined,
          cancellationRequestId: order.cancellationRequestId,
          expectedCurrentStatus: order.status,
          expectedUpdatedAtUtc: order.updated_at,
          exceptionReason: approve ? undefined : reason.trim(),
        }),
      }),
    onSuccess: (_, approve) => toast.success(approve ? "Order cancelled" : "Cancellation declined"),
    onError: (error) => toast.error(error.message),
    onSettled: async () => {
      await Promise.all(
        ["orders", "waiter-orders", "service-desk", "tables", "cancellation-history"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  return (
    <fieldset
      disabled={decide.isPending || decide.isSuccess}
      className="mt-2 flex flex-wrap items-center gap-2"
    >
      {!declining && <CancellationOutcomeField value={outcome} onChange={setOutcome} />}
      {declining && (
        <input
          className={input}
          maxLength={400}
          aria-label="Reason for declining"
          placeholder="Reason for declining"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      )}
      <button
        type="button"
        className="rounded-xl bg-destructive px-3 py-2 font-semibold text-destructive-foreground disabled:opacity-50"
        disabled={declining ? !reason.trim() : !outcome}
        onClick={() => decide.mutate(!declining)}
      >
        {declining ? "Confirm decline" : "Approve cancellation"}
      </button>
      <button
        type="button"
        className="rounded-xl border px-3 py-2"
        onClick={() => setDeclining(!declining)}
      >
        {declining ? "Back" : "Decline"}
      </button>
    </fieldset>
  );
}

export function CancellationQueue({
  orders,
  restaurantId,
  manager,
}: {
  orders: Order[];
  restaurantId: string;
  manager: boolean;
}) {
  const pending = orders.filter((o) => o.cancellationRequestId);
  if (!pending.length) return null;
  return (
    <section className="my-4 space-y-3 rounded-2xl border border-amber-500/50 bg-card p-4 text-sm">
      <h2 className="font-bold">Cancellation review · {pending.length}</h2>
      {pending.map((order) => (
        <div key={order.cancellationRequestId} className="border-t pt-3">
          <strong>
            Table {order.table_number} · #{order.order_number} · {order.status}
          </strong>
          <p className="break-words">
            {order.customerCancellation ? "Customer" : "Staff"} · {order.cancellationReason}
          </p>
          <p className="text-xs text-muted-foreground">
            Pause preparation until the manager decides. Approval cancels the entire order and
            releases its reservations.
          </p>
          {manager && <Decision order={order} restaurantId={restaurantId} />}
        </div>
      ))}
    </section>
  );
}

type History = {
  total: number;
  cancelled: number;
  rejected: number;
  portions: number;
  waste: number;
  rows: {
    id: string;
    at: string;
    action: string;
    actor?: string;
    reason?: string;
    item?: string;
    orderNumber: number;
    quantity: number;
    cost?: number;
  }[];
};
export function CancellationHistory({ restaurantId }: { restaurantId: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [month, setMonth] = useState(() =>
    new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7),
  );
  const query = useQuery({
    queryKey: ["cancellation-history", restaurantId, month, page],
    enabled: open && !!month,
    queryFn: () =>
      apiClient<History>(
        base(restaurantId) + "/history?month=" + encodeURIComponent(month) + "&page=" + page,
      ),
  });
  const data = query.data;
  return (
    <details
      className="mb-6 rounded-2xl border bg-card p-4 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">Cancellation history</summary>
      <div className="my-3 flex flex-wrap items-center gap-3">
        <label>
          Month (IST){" "}
          <input
            type="month"
            className="rounded-lg border bg-background p-2"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <button disabled={query.isFetching || !month} onClick={() => void query.refetch()}>
          Refresh
        </button>
      </div>
      {!month ? null : query.isError ? (
        <p role="alert">Could not load cancellation history.</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : (
        <>
          <p className="mb-2 font-medium">
            {data.cancelled} whole {data.cancelled === 1 ? "order" : "orders"} cancelled ·{" "}
            {data.rejected} rejected · {data.portions}{" "}
            {data.portions === 1 ? "portion" : "portions"} cancelled · ₹{data.waste.toFixed(2)}{" "}
            recorded waste
          </p>
          {!data.total && <p>No cancellation events this month.</p>}
          {data.rows.map((row) => (
            <article className="break-words border-t py-3" key={row.id}>
              <strong>
                #{row.orderNumber} ·{" "}
                {row.action === "NotCooked"
                  ? "Not cooked"
                  : row.action === "KitchenWaste"
                    ? "Cooked / wasted"
                    : row.action}
              </strong>{" "}
              {row.item && (
                <span>
                  {" "}
                  · {row.quantity} × {row.item}
                </span>
              )}
              <p>
                {row.action === "Requested" || row.action === "Declined"
                  ? row.reason?.replace(/^Cancellation (requested|declined): /, "")
                  : row.reason}
              </p>
              {row.cost != null && <p>Recorded waste ₹{row.cost.toFixed(2)}</p>}
              <p className="text-xs text-muted-foreground">
                {row.actor || "Staff"} ·{" "}
                {new Date(row.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
              </p>
            </article>
          ))}
          {(page > 1 || data.total > 20) && (
            <div className="flex justify-between">
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>Page {page}</span>
              <button disabled={page * 20 >= data.total} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </details>
  );
}

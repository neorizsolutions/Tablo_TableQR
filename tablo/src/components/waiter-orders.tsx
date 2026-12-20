import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Bell } from "lucide-react";
import { apiClient } from "@/services/apiClient";
import { endpoint, waiterAlerts, type WaiterFeed, type WaiterOrder } from "@/lib/waiter-orders";

export function WaiterPreference({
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
        <strong>Waiter assignment and alerts</strong>
        <span className="mt-1 block text-xs text-muted-foreground">
          New dine-in orders keep the name of the person who takes or accepts them. Floor staff see
          new orders and the assigned person gets a ready alert on the dashboard. Open orders keep
          their current settings.
        </span>
      </span>
    </label>
  );
}

export function WaiterSettings({ restaurantId }: { restaurantId: string }) {
  const client = useQueryClient();
  const key = ["waiter-settings", restaurantId];
  const url = endpoint(restaurantId) + "/settings";
  const query = useQuery({ queryKey: key, queryFn: () => apiClient<{ enabled: boolean }>(url) });
  const save = useMutation({
    mutationFn: (enabled: boolean) =>
      apiClient<{ enabled: boolean }>(url, { method: "PUT", body: JSON.stringify({ enabled }) }),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      void client.invalidateQueries({ queryKey: ["waiter-orders", restaurantId] });
      toast.success("Waiter settings saved for new orders");
    },
    onError: (error) => toast.error(error.message),
  });
  if (!query.data)
    return query.isError ? <p role="alert">Could not load waiter settings.</p> : null;
  return (
    <fieldset disabled={save.isPending} className="border-t pt-4">
      <WaiterPreference checked={query.data.enabled} change={save.mutate} />
    </fieldset>
  );
}

export function WaiterAlerts({
  feed,
  employeeId,
  floor,
}: {
  feed?: WaiterFeed;
  employeeId?: string;
  floor?: boolean;
}) {
  if (!feed || !employeeId) return null;
  const alerts = waiterAlerts(feed.orders, employeeId);
  if (!alerts.length) return null;
  return (
    <aside
      aria-label="Order alerts"
      className="my-4 flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 text-sm"
    >
      <Bell className="h-4 w-4 text-primary" />
      <div className="min-w-0 flex-1 space-y-1 break-words" aria-live="polite">
        {alerts.map((alert) => (
          <p key={alert.key}>{alert.text}</p>
        ))}
      </div>
      {!floor && (
        <Link to="/dashboard" search={{ tab: "floor" }} className="font-semibold text-primary">
          View floor
        </Link>
      )}
    </aside>
  );
}

export function Assignment({
  order,
  waiters,
  restaurantId,
}: {
  order: WaiterOrder;
  waiters: WaiterFeed["waiters"];
  restaurantId: string;
}) {
  const client = useQueryClient();
  const [target, setTarget] = useState("");
  const save = useMutation({
    mutationFn: () =>
      apiClient(endpoint(restaurantId) + "/" + order.id, {
        method: "PUT",
        body: JSON.stringify({
          waiterId: target,
          expectedWaiterId: order.assignedWaiterId,
          expectedAssignedAtUtc: order.assignedAtUtc,
        }),
      }),
    onSuccess: () => {
      setTarget("");
      toast.success("Order reassigned");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => client.invalidateQueries({ queryKey: ["waiter-orders", restaurantId] }),
  });
  const options = waiters?.filter((w) => w.id !== order.assignedWaiterId);
  return (
    <div className="mt-3 text-xs">
      <p className="break-words font-semibold">
        {order.assignedWaiterId
          ? "Assigned to " + order.assignedWaiterName
          : "Accept to take this order"}
      </p>
      {order.assignedWaiterId && !!options?.length && (
        <div className="mt-2 flex gap-2">
          <select
            aria-label={"Reassign order " + order.orderNumber}
            className="min-w-0 flex-1 rounded-lg border bg-card p-2"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            disabled={save.isPending}
          >
            <option value="">Choose another waiter</option>
            {options.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!target || save.isPending}
            onClick={() => save.mutate()}
            className="font-semibold text-primary disabled:opacity-50"
          >
            Reassign
          </button>
        </div>
      )}
    </div>
  );
}

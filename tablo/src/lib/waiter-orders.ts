export const endpoint = (id: string) => "/restaurants/" + id + "/waiter-orders";

export type WaiterOrder = {
  id: string;
  status: "Placed" | "Accepted" | "Preparing" | "Ready";
  cancellationPending?: boolean;
  orderNumber: number;
  tableNumber: number;
  groupLabel?: string | null;
  assignedWaiterId?: string | null;
  assignedWaiterName?: string | null;
  assignedAtUtc?: string | null;
};

export type WaiterFeed = {
  enabled: boolean;
  orders: WaiterOrder[];
  waiters?: { id: string; name: string }[] | null;
};

export function waiterAlerts(orders: WaiterOrder[], employeeId: string) {
  return orders.flatMap((order) => {
    if (order.cancellationPending) return [];
    const mine = order.assignedWaiterId === employeeId;
    const label =
      order.status === "Placed" && !order.assignedWaiterId
        ? "New order"
        : mine && order.status === "Ready"
          ? "Ready to serve"
          : null;
    if (!label) return [];
    const table = "Table " + order.tableNumber + (order.groupLabel ? " · " + order.groupLabel : "");
    return [
      {
        key: order.id + ":" + order.status,
        text: label + " · " + table + " · #" + order.orderNumber,
      },
    ];
  });
}

export function newWaiterAlerts(old: WaiterOrder[], orders: WaiterOrder[], employeeId: string) {
  const seen = new Set(waiterAlerts(old, employeeId).map((alert) => alert.key));
  const alerts = waiterAlerts(orders, employeeId).filter((alert) => !seen.has(alert.key));
  const previous = new Map(old.map((order) => [order.id, order.assignedWaiterId]));
  for (const order of orders) {
    const prior = previous.get(order.id);
    if (
      prior &&
      prior !== employeeId &&
      order.assignedWaiterId === employeeId &&
      order.status !== "Ready"
    ) {
      alerts.push({
        key: order.id + ":handoff",
        text: "Assigned to you · Table " + order.tableNumber + " · #" + order.orderNumber,
      });
    }
  }
  return alerts;
}

import { waiterAlerts, type WaiterOrder } from "./waiter-orders";
import type { Order } from "@/types";

export function activeOperationalAlerts(
  orders: Pick<Order, "id" | "cancellationRequestId" | "table_number" | "order_number">[],
  waiterOrders: WaiterOrder[],
  employeeId: string,
  manager: boolean,
) {
  const alerts = waiterAlerts(waiterOrders, employeeId).map((alert) => ({
    ...alert,
    tableNumber: waiterOrders.find((order) => alert.key === `${order.id}:${order.status}`)
      ?.tableNumber,
  }));
  for (const order of waiterOrders) {
    if (
      order.assignedWaiterId === employeeId &&
      order.assignedAtUtc &&
      order.status !== "Ready" &&
      !order.cancellationPending
    )
      alerts.push({
        key: `${order.id}:assigned:${order.assignedAtUtc}`,
        text: `Assigned to you · Table ${order.tableNumber} · #${order.orderNumber}`,
        tableNumber: order.tableNumber,
      });
  }
  if (manager)
    for (const order of orders) {
      if (order.cancellationRequestId)
        alerts.push({
          key: `${order.id}:cancellation:${order.cancellationRequestId}`,
          text: `Cancellation approval requested · Table ${order.table_number} · #${order.order_number}`,
          tableNumber: order.table_number,
        });
    }
  return [...new Map(alerts.map((alert) => [alert.key, alert])).values()];
}

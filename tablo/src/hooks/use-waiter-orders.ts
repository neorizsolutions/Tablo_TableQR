import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/services/apiClient";
import { endpoint, newWaiterAlerts, type WaiterFeed, type WaiterOrder } from "@/lib/waiter-orders";

export function useWaiterOrders(
  restaurantId: string | undefined,
  employeeId: string | undefined,
  allowed: boolean,
) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["waiter-orders", restaurantId, employeeId],
    queryFn: () => apiClient<WaiterFeed>(endpoint(restaurantId!)),
    enabled: Boolean(restaurantId && employeeId && allowed),
    refetchInterval: (q) => (q.state.data?.enabled || q.state.data?.orders.length ? 15000 : false),
  });
  const data = allowed ? query.data : undefined;
  const previous = useRef<{ scope: string; orders: WaiterOrder[] } | null>(null);
  useEffect(() => {
    if (!data || !employeeId) return;
    const scope = restaurantId + ":" + employeeId;
    const old = previous.current?.scope === scope ? previous.current.orders : null;
    previous.current = { scope, orders: data.orders };
    if (!old || old === data.orders) return;
    // A missed hub message must not leave the floor cards behind the alerts.
    void client.invalidateQueries({ queryKey: ["orders", restaurantId] });
    for (const alert of newWaiterAlerts(old, data.orders, employeeId)) {
      toast.info(alert.text, { id: scope + alert.key });
    }
  }, [data, employeeId, restaurantId, client]);
  return data;
}

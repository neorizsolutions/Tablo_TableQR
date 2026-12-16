import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getActiveOrders, getOrderById, updateOrderStatus } from "@/services/api";
import { OrderStatus } from "@/types";
import { toast } from "sonner";
import { useEffect, useMemo, useRef } from "react";
import { HubConnectionBuilder, type HubConnection } from "@microsoft/signalr";
import { API_BASE_URL } from "@/services/apiClient";
import { subscribeCustomerOrder } from "@/services/customer-order-events";

// Layout alerts and the active operations screen share one restaurant connection.
const orderConnections = new Map<string, { connection: HubConnection; users: number }>();
function releaseOrderConnection(restaurantId: string) {
  const entry = orderConnections.get(restaurantId);
  if (entry && --entry.users === 0) {
    orderConnections.delete(restaurantId);
    void entry.connection.stop();
  }
}

export function useOrders(restaurantId: string | null) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["orders", restaurantId], [restaurantId]);

  const query = useQuery({
    queryKey,
    queryFn: () => getActiveOrders(restaurantId!),
    enabled: !!restaurantId,
    staleTime: 1000 * 60, // 1 minute
    refetchInterval: (q) =>
      q.state.data?.some(
        (o) => o.cancellationReview && !["served", "cancelled", "rejected"].includes(o.status),
      )
        ? 15000
        : false,
  });

  const last = useRef<{ tenant: string; orders: NonNullable<typeof query.data> } | null>(null);
  useEffect(() => {
    if (!restaurantId || !query.data) return;
    const previous = last.current;
    last.current = { tenant: restaurantId, orders: query.data };
    if (previous?.tenant !== restaurantId) return;
    const old = new Map(previous.orders.map((o) => [o.id, o]));
    for (const order of query.data) {
      if (!order.cancellationReview) continue;
      const prior = old.get(order.id);
      const label = "Table " + order.table_number + " · #" + order.order_number;
      if (
        order.cancellationRequestId &&
        order.cancellationRequestId !== prior?.cancellationRequestId
      )
        toast.warning("Pause for cancellation review · " + label, {
          id: restaurantId + ":" + order.id + ":" + order.cancellationRequestId,
        });
      else if (
        prior &&
        prior.status !== order.status &&
        ["cancelled", "rejected"].includes(order.status)
      )
        toast.info("Order " + order.status + " · " + label, {
          id: restaurantId + ":" + order.id + ":" + order.status,
        });
      else if (prior?.cancellationRequestId && !order.cancellationRequestId)
        toast.info("Cancellation declined · " + label, {
          id: restaurantId + ":" + order.id + ":declined:" + prior.cancellationRequestId,
        });
    }
  }, [query.data, restaurantId]);

  useEffect(() => {
    if (!restaurantId) return;
    const existing = orderConnections.get(restaurantId);
    if (existing) {
      existing.users++;
      return () => releaseOrderConnection(restaurantId);
    }

    const hubUrl = API_BASE_URL.replace(/\/api\/?$/, "/hubs/order");
    const token = localStorage.getItem("tablo_token");
    const connection = new HubConnectionBuilder()
      .withUrl(hubUrl, {
        accessTokenFactory: () => token || "",
      })
      .withAutomaticReconnect()
      .build();
    orderConnections.set(restaurantId, { connection, users: 1 });

    const refreshAssignments = () => {
      void queryClient.invalidateQueries({ queryKey: ["waiter-orders", restaurantId] });
    };
    const refreshActiveAssignments = () => {
      void queryClient.invalidateQueries({
        queryKey: ["waiter-orders", restaurantId],
        predicate: (query) => {
          const feed = query.state.data as { enabled: boolean; orders: unknown[] } | undefined;
          return !feed || feed.enabled || feed.orders.length > 0;
        },
      });
    };
    connection.on("WaiterOrdersChanged", refreshAssignments);
    connection.on("OrderStatusUpdated", () => {
      refreshActiveAssignments();
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ["service-desk"] });
      queryClient.invalidateQueries({ queryKey: ["tables"] });
    });

    connection.on("NewOrder", () => {
      refreshActiveAssignments();
      queryClient.invalidateQueries({ queryKey });
    });

    const join = async () => {
      await connection.invoke("JoinRestaurantGroup");
      refreshAssignments();
      void queryClient.invalidateQueries({ queryKey });
    };
    connection.onreconnected(() =>
      join().catch((err) => console.error("SignalR rejoin error:", err)),
    );
    connection
      .start()
      .then(join)
      .catch((err) => console.error("SignalR connection error:", err));

    return () => {
      releaseOrderConnection(restaurantId);
    };
  }, [restaurantId, queryClient, queryKey]);

  return query;
}

export function useUpdateOrderStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      orderId,
      status,
      restaurantId,
      exceptionReason,
      cancellationOutcome,
      expectedCurrentStatus,
      expectedUpdatedAtUtc,
    }: {
      orderId: string;
      status: OrderStatus;
      restaurantId: string;
      exceptionReason?: string;
      cancellationOutcome?: "NotCooked" | "KitchenWaste";
      expectedCurrentStatus?: OrderStatus;
      expectedUpdatedAtUtc?: string;
    }) =>
      updateOrderStatus(orderId, status, restaurantId, exceptionReason, {
        cancellationOutcome,
        expectedCurrentStatus,
        expectedUpdatedAtUtc,
      }),
    onSuccess: (_, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["waiter-orders", variables.restaurantId] });
      // Invalidate queries so all connected screens fetch updated data immediately
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["order"] });
      queryClient.invalidateQueries({ queryKey: ["service-desk"] });
      queryClient.invalidateQueries({ queryKey: ["tables"] });
    },
  });
}

export function useOrderTracking(restaurantId: string | null, orderId: string | null) {
  const queryClient = useQueryClient();
  const queryKey = ["order", orderId];

  const query = useQuery({
    queryKey,
    queryFn: async () => {
      if (!restaurantId || !orderId) throw new Error("Missing params");
      const order = await getOrderById(restaurantId, orderId);
      return order;
    },
    enabled: !!orderId && !!restaurantId,
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (!orderId) return;

    const hubUrl = API_BASE_URL.replace(/\/api\/?$/, "/hubs/order");
    const connection = new HubConnectionBuilder().withUrl(hubUrl).withAutomaticReconnect().build();

    const refresh = subscribeCustomerOrder(connection, queryClient, orderId);

    connection
      .start()
      .then(() => {
        connection
          .invoke("JoinOrderGroup", orderId)
          .then(refresh)
          .catch((err) => console.error("SignalR JoinGroup error:", err));
      })
      .catch((err) => console.error("SignalR connection error:", err));

    return () => {
      connection.stop();
    };
  }, [orderId, queryClient]);

  return query;
}

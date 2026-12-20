import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/apiClient";
import type { TableBill } from "@/services/service-desk";
import type { Order } from "@/types";

type Session = { sessionToken: string; partyCode?: string; expiresAtUtc: string };
export type RatingPrompt = { orderId: string; orderNumber: number; waiterName: string; assignedAtUtc: string; rated: boolean };
export type RestaurantRating = { overallRating: number; foodRating: number; serviceRating: number; ambianceRating: number; comments: string };
type Review = { googleReviewUrl?: string | null; restaurantFeedback?: { eligible: boolean; rated: boolean }; pricing: import("@/lib/billing").Pricing; expiresAtUtc: string; accepted: boolean; orderingClosed: boolean; bills: TableBill[] };

export function useCustomerVisit(qrToken: string) {
  const key = `tablo_customer_visit_${qrToken}`;
  const [session, setSession] = useState<Session | null>(() => {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
  });
  const cache = useQueryClient();
  const root = `/customer-visits/${encodeURIComponent(qrToken)}`;
  const headers = { "X-Customer-Session": session?.sessionToken || "" };
  const scan = useQuery({
    queryKey: ["customerScan", qrToken],
    queryFn: () => apiClient<{ scanToken: string; expiresAtUtc: string }>(`${root}/scan`),
    staleTime: Infinity, refetchOnWindowFocus: false, retry: false,
  });
  const review = useQuery({
    queryKey: ["customerVisit", qrToken, session?.sessionToken],
    queryFn: () => apiClient<Review>(root, { headers }),
    enabled: !!session,
    refetchInterval: 5000,
    retry: false,
  });
  const order = useQuery({
    queryKey: ["customerVisitOrder", qrToken, session?.sessionToken],
    queryFn: async (): Promise<Order | null> => {
      const dto = await apiClient<any>(`${root}/order`, { headers });
      if (!dto) return null;
      return {
        cancellationReview: dto.cancellationReview, cancellationRequestId: dto.cancellationRequestId,
        customerCancellation: dto.customerCancellation, updated_at: dto.updatedAt,
        id: dto.id, order_number: dto.orderNumber, table_number: dto.tableNumber,
        table_id: dto.tableId, group_label: dto.groupLabel, dining_group_id: dto.diningGroupId,
        status: dto.status.toLowerCase(), total: dto.totalAmount, subtotal: dto.subtotal,
        tax: dto.tax, discount: dto.discount, placed_at: dto.createdAt, exception_reason: dto.exceptionReason,
        items: dto.items.map((item: any) => ({ id: item.id, menu_item_id: item.menuItemId, special_instructions: item.specialInstructions,
          name: item.name, qty: item.quantity, price: item.unitPrice })),
      };
    },
    enabled: !!session,
    refetchInterval: 5000,
    retry: false,
  });
  const refresh = async () => {
    await cache.invalidateQueries({ queryKey: ["customerVisit", qrToken] });
    await cache.invalidateQueries({ queryKey: ["customerVisitOrder", qrToken] });
  };
  async function enroll(path: string, body: unknown) {
    if (!scan.data) throw new Error("The table session could not start. Refresh and try again.");
    const result = await apiClient<Session>(`${root}/${path}`, { method: "POST",
      body: JSON.stringify({ ...(body as object), scanToken: scan.data.scanToken }) });
    localStorage.setItem(key, JSON.stringify(result));
    setSession(result);
  }
  async function submit(items: unknown[]) {
    const pendingKey = `${key}_pending`;
    // Retry with the same operation ID. The server rejects a changed cart if it already committed.
    const pending = JSON.parse(localStorage.getItem(pendingKey) || "null");
    const saved = { operationId: pending?.operationId ?? crypto.randomUUID(), qrToken, items };
    localStorage.setItem(pendingKey, JSON.stringify(saved));
    try {
      const result = await apiClient<{ orderId: string }>(`${root}/orders`, {
        method: "POST", headers, body: JSON.stringify(saved),
      });
      localStorage.removeItem(pendingKey);
      await refresh();
      return result;
    } catch (error) {
      if (error instanceof ApiError && [400, 404, 409].includes(error.status)) localStorage.removeItem(pendingKey);
      if (error instanceof ApiError && error.status === 409 && pending &&
          JSON.stringify(pending.items) !== JSON.stringify(items)) {
        await refresh();
        throw new Error("The earlier order may already have been sent. Check your order and ask staff before reordering.");
      }
      throw error;
    }
  }
  async function request(type: string) {
    await apiClient(`${root}/${type === "RequestBill" ? "request-bill" : "call-waiter"}`, { method: "POST", headers });
    await refresh();
  }
  async function requestCancellation(current: Order, reason: string) {
    try {
      await apiClient(root + "/cancel-order", { method: "POST", headers,
        body: JSON.stringify({ orderId: current.id, expectedUpdatedAtUtc: current.updated_at, reason }) });
    } finally {
      await refresh();
    }
  }
  async function rate(rating: RestaurantRating) {
    try {
      await apiClient(root + "/restaurant-feedback", {
        method: "POST", headers,
        body: JSON.stringify(rating),
      });
    } finally {
      void cache.invalidateQueries({ queryKey: ["customerVisit", qrToken, session?.sessionToken] });
    }
  }
  function leave() {
    localStorage.removeItem(key);
    localStorage.removeItem(`${key}_pending`);
    setSession(null);
    void scan.refetch();
  }
  return { session, review, order, enroll, submit, request, rate, requestCancellation, leave, refresh };
}

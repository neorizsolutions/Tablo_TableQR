import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getMenu, updateMenuItem } from "@/services/api";
import { MenuItem } from "@/types";
import { useEffect } from "react";
import { HubConnectionBuilder } from "@microsoft/signalr";
import { API_BASE_URL } from "@/services/apiClient";

export function useMenu(restaurantId: string | null) {
  const queryClient = useQueryClient();
  const queryKey = ["menu", restaurantId];

  const query = useQuery({
    queryKey,
    queryFn: () => getMenu(restaurantId!),
    enabled: !!restaurantId,
    staleTime: 1000 * 60 * 5, // 5 minutes
    // Renew private image links even on menu screens left open for several days.
    refetchInterval: 1000 * 60 * 60,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!restaurantId) return;

    const hubUrl = API_BASE_URL.replace(/\/api\/?$/, "/hubs/order");
    const connection = new HubConnectionBuilder()
      .withUrl(hubUrl)
      .withAutomaticReconnect()
      .build();

    connection.on("MenuUpdated", () => {
      queryClient.invalidateQueries({ queryKey });
    });

    let isMounted = true;
    connection.start().then(() => {
      if (isMounted) {
        connection.invoke("JoinMenuUpdatesGroup", restaurantId).catch(err => console.error("SignalR JoinGroup error:", err));
      }
    }).catch(err => console.error("SignalR Connection Error: ", err));

    return () => {
      isMounted = false;
      if (connection.state === "Connected") {
        connection.invoke("LeaveMenuUpdatesGroup", restaurantId)
          .then(() => connection.stop())
          .catch(() => connection.stop());
      } else {
        connection.stop();
      }
    };
  }, [restaurantId, queryClient, queryKey.join(",")]);

  return query;
}

export function useAdminMenu(restaurantId: string | null, enabled = true) {
  const queryKey = ["adminMenu", restaurantId];

  return useQuery({
    queryKey,
    queryFn: () => import("@/services/api").then(m => m.getAdminMenu(restaurantId!)),
    enabled: !!restaurantId && enabled,
    refetchInterval: 1000 * 60 * 60,
    refetchOnWindowFocus: true,
  });
}

export function useUpdateMenuItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ itemId, categoryId, updates }: { itemId: string; categoryId?: string; updates: Partial<MenuItem> }) => {
      // The original api.ts has a simpler updateMenuItem for availability toggle
      if (updates.available !== undefined && Object.keys(updates).length === 1) {
        return updateMenuItem(itemId, updates);
      }
      return import("@/services/api").then(m => m.updateMenuItemApi(itemId, categoryId!, updates));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu"] });
      queryClient.invalidateQueries({ queryKey: ["adminMenu"] });
    },
  });
}

export function useCreateMenuItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ restaurantId, categoryId, item }: { restaurantId: string; categoryId: string; item: Partial<MenuItem> }) =>
      import("@/services/api").then(m => m.createMenuItemApi(restaurantId, categoryId, item)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu"] });
      queryClient.invalidateQueries({ queryKey: ["adminMenu"] });
    },
  });
}

export function useDeleteMenuItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => import("@/services/api").then(m => m.deleteMenuItemApi(itemId)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu"] });
      queryClient.invalidateQueries({ queryKey: ["adminMenu"] });
    },
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ restaurantId, name, kitchenStationId }: { restaurantId: string; name: string; kitchenStationId?: string | null }) =>
      import("@/services/api").then(m => m.createCategory(restaurantId, name, kitchenStationId)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu"] });
      queryClient.invalidateQueries({ queryKey: ["adminMenu"] });
    },
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ categoryId, name, kitchenStationId }: { categoryId: string; name: string; kitchenStationId?: string | null }) =>
      import("@/services/api").then(m => m.updateCategory(categoryId, name, kitchenStationId)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu"] });
      queryClient.invalidateQueries({ queryKey: ["adminMenu"] });
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (categoryId: string) => import("@/services/api").then(m => m.deleteCategory(categoryId)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu"] });
      queryClient.invalidateQueries({ queryKey: ["adminMenu"] });
    },
  });
}

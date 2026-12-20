import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/apiClient";
import type { Pricing } from "@/lib/billing";

export function useFoodPricing(restaurantId: string) {
  return useQuery({
    queryKey: ["food-pricing", restaurantId],
    queryFn: () => apiClient<Pricing>("/restaurants/" + restaurantId + "/settings/billing/pricing"),
    enabled: Boolean(restaurantId),
    retry: 1,
    refetchInterval: 60000,
  });
}

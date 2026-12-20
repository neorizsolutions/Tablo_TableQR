import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getSettings,
  updateAcceptingOrders,
  updateRestaurantProfile,
  type UpdateRestaurantProfilePayload,
} from "@/services/api";

export function useSettings(restaurantId: string | undefined) {
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ["settings", restaurantId],
    queryFn: () => getSettings(restaurantId!),
    enabled: !!restaurantId,
  });

  const updateAcceptingOrdersMutation = useMutation({
    mutationFn: (isAcceptingOrders: boolean) =>
      updateAcceptingOrders(restaurantId!, isAcceptingOrders),
    onSuccess: (data) => {
      queryClient.setQueryData(["settings", restaurantId], data);
      queryClient.invalidateQueries({ queryKey: ["settings", restaurantId] });
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: (payload: UpdateRestaurantProfilePayload) =>
      updateRestaurantProfile(restaurantId!, payload),
    onSuccess: (data) => {
      queryClient.setQueryData(["settings", restaurantId], data);
      queryClient.invalidateQueries({ queryKey: ["settings", restaurantId] });
      queryClient.invalidateQueries({ queryKey: ["tableBill"] });
    },
  });

  return {
    settings: settingsQuery.data,
    isLoading: settingsQuery.isLoading,
    error: settingsQuery.error,
    refetch: settingsQuery.refetch,
    updateAcceptingOrders: updateAcceptingOrdersMutation.mutateAsync,
    isUpdating: updateAcceptingOrdersMutation.isPending,
    updateProfile: updateProfileMutation.mutateAsync,
    isUpdatingProfile: updateProfileMutation.isPending,
  };
}

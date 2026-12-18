import { apiClient } from "./apiClient";

export interface RewardCustomer {
  id: string;
  name: string;
  phone: string;
  consentGiven: boolean;
  visits: number;
  stamps: number;
}
export interface VisitReward {
  id: string;
  customerId: string;
  itemName: string;
  menuItemId: string;
  createdAtUtc: string;
  redemptionBillId?: string | null;
  redemptionOrderItemId?: string | null;
  state: string;
  rewardCost?: number | null;
  costComplete?: boolean | null;
}
export interface RewardsWorkspace {
  program: { enabled: boolean; menuItemId?: string | null; requiredStamps: number };
  menu: { id: string; name: string }[];
  customers: RewardCustomer[];
  rewards: VisitReward[];
  totalRecordedRewardCost: number;
  incompleteCosts: number;
}
export interface RewardBill {
  id: string;
  billNumber?: string;
  tableNumberSnapshot: number;
  settledAtUtc?: string | null;
  totalAmount: number;
}
export interface RewardBillReview {
  id: string;
  revision: string;
  totalAmount: number;
  canSettle: boolean;
  orders: {
    status: string;
    items: {
      id: string;
      menuItemId: string;
      name: string;
      quantity: number;
      unitPrice: number;
      isCancelled: boolean;
      cancelledQuantity: number;
      isRefill: boolean;
    }[];
  }[];
}
const base = (restaurantId: string) => `/restaurants/${restaurantId}/visit-rewards`;
export const visitRewardsApi = {
  get: (restaurantId: string) => apiClient<RewardsWorkspace>(base(restaurantId)),
  bills: (restaurantId: string) => apiClient<RewardBill[]>(`${base(restaurantId)}/bills`),
  bill: (restaurantId: string, billId: string) =>
    apiClient<RewardBillReview>(`${base(restaurantId)}/bills/${billId}`),
  configure: (restaurantId: string, enabled: boolean, menuItemId: string) =>
    apiClient(`${base(restaurantId)}/program`, {
      method: "PUT",
      body: JSON.stringify({ enabled, menuItemId: menuItemId || null }),
    }),
  verify: (restaurantId: string, customerId: string, billId: string, confirmedPresent: boolean) =>
    apiClient<{ alreadyVerified: boolean; rewardUnlocked?: boolean; message?: string }>(
      `${base(restaurantId)}/visits`,
      { method: "POST", body: JSON.stringify({ customerId, billId, confirmedPresent }) },
    ),
  redeem: (
    restaurantId: string,
    rewardId: string,
    billId: string,
    orderItemId: string,
    operationId: string,
    expectedRevision: string,
  ) =>
    apiClient(`${base(restaurantId)}/${rewardId}/redeem`, {
      method: "POST",
      body: JSON.stringify({ billId, orderItemId, operationId, expectedRevision }),
    }),
};

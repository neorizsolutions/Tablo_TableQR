import { apiClient, API_BASE_URL } from "./apiClient";

export interface BillReadyDetail {
  diningGroupId: string | null;
  groupLabel: string | null;
  billNumber: string;
  totalAmount: number;
  remainingAmount: number;
  orderCount: number;
  itemCount: number;
  isGroupBill: boolean;
}

export interface RecentSettledBill {
  billId: string;
  billNumber: string;
  tableId: string | null;
  tableNumber: number;
  groupLabel: string | null;
  totalAmount: number;
  paymentMethod: string;
  settledAtUtc: string;
}

export interface ServiceTable {
  id: string;
  tableNumber: number;
  isActive: boolean;
  status?: "Available" | "Occupied" | "Bill Requested" | "Bill Ready";
  activeOrdersCount?: number;
  billReadyGroups?: { diningGroupId: string | null; groupLabel: string | null }[];
  billReadyDetails?: BillReadyDetail[];
  activeDiningGroups?: DiningGroup[];
  openBillTotal?: number;
}
export interface BillItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  releaseState?: string;
  courseName?: string;
  isRefill?: boolean;
  cancelledQuantity?: number;
  isCancelled?: boolean;
  packingIntent?: "DineIn" | "Takeaway";
}
export interface BillOrder {
  id: string;
  orderNumber: number;
  status: string;
  totalAmount: number;
  items: BillItem[];
}
export interface TableBill {
  diningGroupId?: string | null;
  groupLabel?: string | null;
  parentBillId?: string | null;
  shareDescription?: string | null;
  paidAmount: number;
  remainingAmount: number;
  payments?: {
    id: string;
    method: string;
    amount: number;
    collectedAtUtc: string;
    actorEmployeeId: string;
    receiptNumber?: string | null;
    actorEmployeeName?: string | null;
  }[];
  restaurantName?: string | null;
  restaurantAddress?: string | null;
  restaurantContactPhone?: string | null;
  restaurantContactEmail?: string | null;
  restaurantGstin?: string | null;
  receiptFooter?: string | null;
  paymentMethods?: string[] | null;
  legalName?: string | null;
  registeredAddress?: string | null;
  registeredState?: string | null;
  businessRegistration?: string | null;
  fssaiNumber?: string | null;
  hideContact?: boolean;
  cgst?: number | null;
  sgst?: number | null;
  igst?: number | null;
  taxInclusive?: boolean;
  billNumber?: string | null;
  roundOff?: number;
  splitAtUtc?: string | null;
  settledByEmployeeId?: string | null;
  settledByEmployeeName?: string | null;
  id: string;
  tableNumber: number;
  status: "Open" | "Settled";
  revision: string;
  createdAtUtc: string;
  settledAtUtc: string | null;
  paymentMethod: string | null;
  subtotal: number;
  packagingCharge?: number;
  leftoverPackingCharge?: number;
  vehiclePlate?: string;
  parkingBay?: string;
  tax: number;
  discount: number;
  totalAmount: number;
  canSettle: boolean;
  orders: BillOrder[];
}
export interface BillReview {
  tableId: string;
  tableNumber: number;
  openBills: TableBill[];
  openBill: TableBill | null;
  unbilledActiveOrderCount: number;
  recentSettlements: TableBill[];
}
export interface StaffOrderRequest {
  diningGroupId?: string;
  operationId: string;
  tableId: string;
  items: {
    menuItemId: string;
    quantity: number;
    releaseState?: "Fired" | "Held";
    courseName?: string;
    packingIntent?: "DineIn" | "Takeaway";
    specialInstructions?: string;
    selectedModifiers?: { modifierGroupId: string; modifierOptionId: string }[];
  }[];
}
export interface SettlementRequest {
  operationId: string;
  expectedRevision: string;
  expectedTotal: number;
  paymentMethod: string;
}
export class ServiceDeskError extends Error {
  status: number;
  constructor(
    message: string,
    status: number,
  ) {
    super(message);
    this.name = "ServiceDeskError";
    this.status = status;
  }
}

export async function serviceDeskRequest<T>(
  restaurantId: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const method = body === undefined ? "GET" : "POST";
  const options: RequestInit = {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
  try {
    return await apiClient<T>(`/restaurants/${restaurantId}/service-desk/${path}`, options);
  } catch (err: any) {
    throw new ServiceDeskError(
      err.message || `Request failed (${err.status || 500}).`,
      err.status || 500,
    );
  }
}

export const getServiceTables = (restaurantId: string) =>
  serviceDeskRequest<ServiceTable[]>(restaurantId, "tables");
export const getBillReview = (restaurantId: string, tableId: string, groupId?: string) =>
  serviceDeskRequest<BillReview>(
    restaurantId,
    `tables/${tableId}/bill${groupId ? `?diningGroupId=${groupId}` : ""}`,
  );
export const getTableBillById = (restaurantId: string, billId: string) =>
  serviceDeskRequest<TableBill>(restaurantId, `bills/${billId}`);
export const openTableBill = (restaurantId: string, tableId: string) =>
  serviceDeskRequest<TableBill>(restaurantId, `tables/${tableId}/bill/open`, {});
export const submitStaffOrder = (restaurantId: string, body: StaffOrderRequest) =>
  serviceDeskRequest<{ orderId: string; orderNumber: number }>(restaurantId, "orders", body);
export const settleTableBill = (restaurantId: string, billId: string, body: SettlementRequest) =>
  serviceDeskRequest<TableBill>(restaurantId, `bills/${billId}/settle`, body);

export interface DiningGroup {
  id: string;
  tableId: string;
  label: string;
  createdAtUtc: string;
}
export const getDiningGroups = (restaurantId: string, tableId: string) =>
  serviceDeskRequest<DiningGroup[]>(restaurantId, `tables/${tableId}/groups`);

export const createDiningGroup = (restaurantId: string, tableId: string, label: string, operationId: string, guestCount?: number) =>
  serviceDeskRequest<DiningGroup>(restaurantId, `tables/${tableId}/groups`, { label, operationId, guestCount });

export type BillSplitRequest = {
  operationId: string;
  expectedRevision: string;
} & ({ amounts: number[] } | { items: Record<string, number>[] });

export const getBillSplitPreview = (restaurantId: string, billId: string, body: BillSplitRequest) =>
  serviceDeskRequest<TableBill[]>(restaurantId, `bills/${billId}/split-preview`, body);

export const splitTableBill = (restaurantId: string, billId: string, body: BillSplitRequest) =>
  serviceDeskRequest<TableBill[]>(restaurantId, `bills/${billId}/split`, body);

export const transferTableVisit = (
  restaurantId: string,
  body: {
    sourceTableId: string;
    targetTableId: string;
    sourceDiningGroupId?: string;
    targetDiningGroupId?: string;
    reason?: string;
  },
) => serviceDeskRequest<{ success: boolean; message: string }>(restaurantId, "transfer", body);

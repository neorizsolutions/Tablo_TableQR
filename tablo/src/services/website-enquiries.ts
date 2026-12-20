import { apiClient } from "./apiClient";

export type EnquiryStatus = "New" | "Contacted" | "Closed";
export interface WebsiteEnquiryItem {
  id: string;
  name: string;
  restaurant: string;
  email: string;
  phone: string;
  city: string;
  plan: string;
  message: string;
  kind: "demo" | "contact";
  status: EnquiryStatus;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  emailStatus: "Pending" | "Sending" | "Sent" | "Failed" | "NotQueued";
  emailAttempts: number;
  emailSentAtUtc?: string | null;
  emailLastError: string;
}
export interface WebsiteEnquiryInbox {
  items: WebsiteEnquiryItem[];
  page: number;
  pageSize: number;
  total: number;
  newCount: number;
  emailConfigured: boolean;
  notificationEmail: string;
  emailMode: "Email" | "Local capture";
}
export function getWebsiteEnquiries(
  filters: { page: number; status: string; kind: string; search: string },
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ page: String(filters.page) });
  for (const key of ["status", "kind", "search"] as const)
    if (filters[key]) query.set(key, filters[key]);
  return apiClient<WebsiteEnquiryInbox>(`/website/enquiries?${query}`, { signal });
}
export function updateWebsiteEnquiryStatus(id: string, status: EnquiryStatus) {
  return apiClient(`/website/enquiries/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}
export function retryWebsiteEnquiryEmail(id: string) {
  return apiClient(`/website/enquiries/${encodeURIComponent(id)}/retry-email`, { method: "POST" });
}

import { BarChart3, CreditCard, Package, Settings2, UtensilsCrossed } from "lucide-react";
import type { NavItem } from "./navigation";

export const WORKSPACE_GROUPS = [
  { id: "service", label: "Service & Orders", icon: UtensilsCrossed },
  { id: "billing", label: "Billing", icon: CreditCard },
  { id: "inventory", label: "Inventory", icon: Package },
  { id: "reports", label: "Reports", icon: BarChart3 },
  { id: "management", label: "Management", icon: Settings2 },
] as const;

export type WorkspaceGroup = (typeof WORKSPACE_GROUPS)[number]["id"];

// This is a presentation layer over the existing registry; IDs, URLs and access rules stay authoritative there.
export function sidebarGroup(item: NavItem): WorkspaceGroup | null {
  if (item.id === "overview" || item.section === "utility") return null;
  if (item.id === "cashier-billing" || item.id === "table-billing") return "billing";
  if (item.section === "operations") return "service";
  if (item.section === "inventory") return "inventory";
  if (item.section === "analytics") return "reports";
  return "management";
}

export function readPinnedMenus(key: string): string[] {
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null) {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed))
        return [...new Set(parsed.filter((id): id is string => typeof id === "string"))].slice(
          0,
          3,
        );
    }
  } catch {
    /* Navigation remains usable if browser storage is unavailable. */
  }
  return ["staff-order-taking", "orders-servicedesk", "cashier-billing"];
}

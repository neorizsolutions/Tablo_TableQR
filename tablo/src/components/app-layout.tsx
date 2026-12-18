import { SubscriptionTrialNotice } from "./subscription-trial-notice";
import { WorkspaceProfile } from "./workspace-profile";
import { type ReactNode } from "react";
import { WorkspaceStatus } from "@/components/workspace-status";
import { Button } from "@/components/ui/button";
import { Navigate, useRouterState } from "@tanstack/react-router";
import { AppSidebar } from "./app-sidebar";
import { WorkspaceThemeScope } from "./workspace-theme";
import { NotificationCentre } from "./notification-centre";
import { useAuth } from "@/hooks/use-auth";
import { useNavigationAccess } from "@/hooks/use-navigation-access";
import { useEffectiveAccess } from "@/hooks/use-effective-access";
import {
  getEmployeeNavItems,
  getRouteMenuItem,
  getVisibleSuperAdminNavigation,
} from "@/config/navigation";

interface AppLayoutProps {
  children: ReactNode;
  selectedOutletId?: string;
  onSelectOutlet?: (outletId: string) => void;
}

export function AppLayout({ children, selectedOutletId, onSelectOutlet }: AppLayoutProps) {
  const { user, roles } = useAuth();
  const permissions = useNavigationAccess();
  const entitlement = useEffectiveAccess(selectedOutletId);
  const location = useRouterState({ select: (state) => state.location });
  if (!user) return <>{children}</>;
  const rawTab =
    "tab" in location.search && typeof location.search.tab === "string"
      ? location.search.tab
      : undefined;
  const currentPage = getRouteMenuItem(
    location.pathname,
    rawTab,
    roles[0] || user.role,
    permissions.data?.allowedMenuIds,
  );
  const floorAccess =
    !permissions.isPending &&
    !permissions.isError &&
    !entitlement.isLoading &&
    !entitlement.isError &&
    ["Admin", "Owner", "Waiter", "Kitchen", "Cashier"].includes(roles[0] || user.role) &&
    getEmployeeNavItems(roles[0] || user.role, permissions.data?.allowedMenuIds ?? null).some(
      (item) =>
        [
          "overview",
          "orders-servicedesk",
          "inventory-stock",
          "cashier-billing",
          "kitchen-queue",
        ].includes(item.id) &&
        (!item.requiredCapabilities?.length ||
          item.requiredCapabilities.some(entitlement.hasCapability)),
    );
  let content = children;
  if (user.role !== "SuperAdmin") {
    const role = roles[0] || user.role;
    const tab =
      "tab" in location.search && typeof location.search.tab === "string"
        ? location.search.tab
        : undefined;
    const current = getRouteMenuItem(
      location.pathname,
      tab,
      role,
      permissions.data ? permissions.data.allowedMenuIds : undefined,
    );
    const items = getEmployeeNavItems(
      role,
      permissions.data ? permissions.data.allowedMenuIds : [],
    ).filter(
      (item) =>
        !item.requiredCapabilities?.length ||
        item.requiredCapabilities.some(entitlement.hasCapability),
    );
    if (permissions.isPending || entitlement.isLoading)
      content = (
        <WorkspaceStatus
          state="loading"
          title="Loading your workspace"
          description="Checking your menu access."
        />
      );
    else if (permissions.isError || entitlement.isError)
      content = (
        <WorkspaceStatus
          state="error"
          title="Your workspace couldn’t load"
          description="We couldn’t verify your menu access. Try again to continue."
          action={
            <Button
              className="rounded-full px-5"
              onClick={() => {
                if (permissions.isError) void permissions.refetch();
                if (entitlement.isError) void entitlement.refetch();
              }}
            >
              Try again
            </Button>
          }
        />
      );
    else if (!current || !items.some((item) => item.id === current.id)) {
      const first = items[0];
      content = first ? (
        <Navigate to={first.to} search={first.search} replace />
      ) : (
        <WorkspaceStatus
          state="restricted"
          title="Workspace access required"
          description="Ask your restaurant administrator to enable a workspace menu for your account."
        />
      );
    }
  }
  return (
    <WorkspaceThemeScope
      title={
        rawTab === "settings" && location.pathname === "/admin"
          ? "Restaurant Settings"
          : user.role === "SuperAdmin"
            ? (
                getVisibleSuperAdminNavigation(user.operatorRole).find(
                  (item) => item.tab === rawTab,
                ) ?? getVisibleSuperAdminNavigation(user.operatorRole)[0]
              )?.label
            : rawTab === "performance" && location.pathname === "/staff"
              ? "Waiter performance"
              : currentPage?.label
      }
      restaurantName={user.restaurantName}
      breadcrumb={
        user.role === "SuperAdmin"
          ? "Platform administration"
          : currentPage?.section === "inventory"
            ? "Inventory & stock"
            : currentPage?.section === "analytics"
              ? "Reports & analytics"
              : currentPage?.section === "management"
                ? "Management"
                : "Restaurant operations"
      }
      profile={<WorkspaceProfile />}
      actions={
        <>
          {onSelectOutlet &&
            entitlement.access?.outlets &&
            entitlement.access.outlets.length > 1 && (
              <select
                aria-label="Select workspace outlet"
                className="hidden max-w-36 rounded-md border bg-background px-2 py-2 text-xs sm:block"
                value={selectedOutletId ?? ""}
                onChange={(event) => onSelectOutlet(event.target.value)}
              >
                <option value="" disabled>
                  Select outlet
                </option>
                {entitlement.access.outlets.map((outlet) => (
                  <option key={outlet.id} value={outlet.id}>
                    {outlet.name}
                  </option>
                ))}
              </select>
            )}
          {floorAccess && user.restaurantId ? (
            <NotificationCentre
              key={`${user.restaurantId}:${user.id}`}
              restaurantId={user.restaurantId}
              employeeId={user.id}
              manager={["Admin", "Owner"].includes(roles[0] || user.role)}
            />
          ) : undefined}
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background md:flex-row">
        <a
          href="#workspace-content"
          className="workspace-skip rounded-md bg-primary px-4 py-2 text-primary-foreground"
        >
          Skip to content
        </a>
        <AppSidebar selectedOutletId={selectedOutletId} onSelectOutlet={onSelectOutlet} />
        <main
          id="workspace-content"
          tabIndex={-1}
          className="workspace-main min-h-0 min-w-0 flex-1 overflow-auto"
        >
          <SubscriptionTrialNotice plan={entitlement.plan} readOnly={entitlement.access?.readOnly} canManage={["Admin", "Owner"].includes(roles[0] || user.role)} />
          {content}
        </main>
      </div>
    </WorkspaceThemeScope>
  );
}

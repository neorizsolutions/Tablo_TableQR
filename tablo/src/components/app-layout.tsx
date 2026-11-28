import { type ReactNode } from "react";
import { WorkspaceStatus } from "@/components/workspace-status";
import { Button } from "@/components/ui/button";
import { Navigate, useRouterState } from "@tanstack/react-router";
import { AppSidebar } from "./app-sidebar";
import { useAuth } from "@/hooks/use-auth";
import { useNavigationAccess } from "@/hooks/use-navigation-access";
import { useEffectiveAccess } from "@/hooks/use-effective-access";
import { getEmployeeNavItems, getRouteMenuItem } from "@/config/navigation";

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
        <WorkspaceStatus state="loading" title="Loading your workspace" description="Checking your menu access." />
      );
    else if (permissions.isError || entitlement.isError)
      content = (
        <WorkspaceStatus
          state="error"
          title="Your workspace couldn’t load"
          description="We couldn’t verify your menu access. Try again to continue."
          action={<Button
            className="rounded-full px-5"
            onClick={() => {
              if (permissions.isError) void permissions.refetch();
              if (entitlement.isError) void entitlement.refetch();
            }}
          >
            Try again
          </Button>}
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
    <div className="flex h-dvh flex-col overflow-hidden bg-background md:flex-row">
      <AppSidebar selectedOutletId={selectedOutletId} onSelectOutlet={onSelectOutlet} />
      <main className="min-h-0 min-w-0 flex-1 overflow-auto">{content}</main>
    </div>
  );
}

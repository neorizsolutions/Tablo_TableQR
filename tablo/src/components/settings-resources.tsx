import { useState } from "react";
import { useEffectiveAccess } from "@/hooks/use-effective-access";
import { useAuth } from "@/hooks/use-auth";
import { EmployeeMenuLink } from "./employee-menu-link";
import { SubscriptionDetailsModal } from "./subscription-details-modal";
import { Button } from "./ui/button";

export function SettingsResources() {
  const { user } = useAuth();
  const entitlement = useEffectiveAccess();
  const [open, setOpen] = useState(false);
  const link =
    "inline-flex rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted";
  return (
    <>
      <section id="settings-access" className="scroll-mt-4 rounded-xl border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Staff & permissions</h2>
        <p className="my-3 text-sm text-muted-foreground">
          Manage employee accounts and choose which workspaces they can access.
        </p>
        <div className="flex flex-wrap gap-2">
          <EmployeeMenuLink to="/staff" className={link}>
            Staff & roles
          </EmployeeMenuLink>
          <EmployeeMenuLink to="/menu-access" className={link}>
            Navigation permissions
          </EmployeeMenuLink>
          <EmployeeMenuLink to="/staff" search={{ tab: "performance" }} className={link}>
            Waiter performance
          </EmployeeMenuLink>
        </div>
      </section>
      <section id="settings-account" className="scroll-mt-4 rounded-xl border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Subscription & account</h2>
        <p className="my-3 text-sm text-muted-foreground">
          {entitlement.isLoading
            ? "Loading subscription…"
            : entitlement.isError
              ? "Subscription details could not load."
              : entitlement.plan?.name || "View your current plan and enabled features."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!entitlement.access} onClick={() => setOpen(true)}>
            View plan & features
          </Button>
          {entitlement.isError && (
            <Button variant="outline" onClick={() => void entitlement.refetch()}>
              Retry
            </Button>
          )}
          <EmployeeMenuLink to="/support" className={link}>
            Help & support
          </EmployeeMenuLink>
        </div>
      </section>
      <SubscriptionDetailsModal
        open={open}
        onOpenChange={setOpen}
        access={entitlement.access}
        restaurantName={user?.restaurantName}
      />
    </>
  );
}

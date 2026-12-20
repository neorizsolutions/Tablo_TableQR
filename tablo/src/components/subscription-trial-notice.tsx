import type { PlanSummary } from "@/services/subscription";

export function SubscriptionTrialNotice({
  plan,
  readOnly = false,
  canManage = true,
}: {
  plan?: PlanSummary;
  readOnly?: boolean;
  canManage?: boolean;
}) {
  if (!plan || (plan.status !== "Trial" && !readOnly)) return null;
  const ended =
    readOnly || (!!plan.endDateUtc && new Date(plan.endDateUtc).getTime() <= Date.now());
  return (
    <aside role="status" className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">
      <p className="font-semibold">
        {ended ? "Your Premium trial has ended" : "Your one-month Premium trial"}
      </p>
      <p>
        {ended
          ? "View and export your existing records. New operations require a paid plan."
          : "₹0 during the trial. No payment details required and no automatic charges."}
      </p>
      {plan.endDateUtc && (
        <p>
          Trial {ended ? "ended" : "ends"}:{" "}
          {new Date(plan.endDateUtc).toLocaleDateString("en-IN", {
            timeZone: "Asia/Kolkata",
            day: "numeric",
            month: "short",
            year: "numeric",
          })}{" "}
          (IST)
        </p>
      )}
      {canManage ? (
        <a className="underline" href="/support">
          Contact Tablo to choose and activate a paid plan
        </a>
      ) : (
        <p>Ask your restaurant administrator to activate a paid plan.</p>
      )}
    </aside>
  );
}

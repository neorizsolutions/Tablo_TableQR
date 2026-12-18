import { WorkspaceThemeScope } from "./workspace-theme";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { apiClient } from "@/services/apiClient";
import { CancellationPreference } from "./cancellation-review";
import { WaiterPreference } from "./waiter-orders";
import { BillingFields } from "./billing-settings";
import type { BillingProfile } from "@/lib/billing";

type Status = { pending: boolean; name: string; email?: string; trialEndDateUtc?: string };
const endpoint = "/restaurant-onboarding";
const input = "mt-1 block w-full rounded-xl border bg-background px-3 py-2.5";
const primary =
  "rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50";

export default function RestaurantSetup({ restaurantId }: { restaurantId: string }) {
  const { user, signOut, finishSetup } = useAuth();
  const status = useQuery({
    queryKey: ["restaurant-onboarding", restaurantId, user?.id],
    queryFn: () => apiClient<Status>(endpoint),
    retry: 1,
    gcTime: 0,
  });
  const { data } = status;
  useEffect(() => {
    if (data && !data.pending) finishSetup(data.name);
  }, [data, finishSetup]);
  return (
    <WorkspaceThemeScope title="Restaurant setup" scrollPage><main className="min-h-full bg-muted/40 px-4 py-8 text-sm text-foreground">
      <div className="mx-auto max-w-xl">
        <header className="mb-6 flex items-center justify-between">
          <img src="/brand/tablo-lockup-v4.svg" alt="Tablo" className="h-7 w-auto" />
          <button onClick={() => void signOut()}>Sign out</button>
        </header>
        <section className="rounded-3xl border bg-card p-5 shadow-sm sm:p-8">
          {status.isError ? (
            <p role="alert">
              Could not load setup.{" "}
              <button className="underline" onClick={() => void status.refetch()}>
                Retry
              </button>
            </p>
          ) : !data?.pending ? (
            <p role="status">Checking restaurant setup…</p>
          ) : user?.role === "Admin" || user?.role === "Owner" ? (
            <Wizard initial={data} />
          ) : (
            <p>
              Your restaurant administrator needs to finish setup before you can open the workspace.{" "}
              <button className="underline" onClick={() => void status.refetch()}>
                Check again
              </button>
            </p>
          )}
        </section>
      </div>
    </main></WorkspaceThemeScope>
  );
}

function Wizard({ initial }: { initial: Status }) {
  const { finishSetup, user } = useAuth();
  const client = useQueryClient();
  const [step, setStep] = useState(0);
  const [details, setDetails] = useState({
    name: initial.name,
    email: initial.email ?? "",
    address: "",
    phone: "",
    gstin: "",
  });
  const [billing, setBilling] = useState<BillingProfile>({
    mode: "None",
    rate: 0,
    receiptFooter: null,
    billPrefix: "BILL",
  });
  const [cancellationReviewEnabled, setCancellationReviewEnabled] = useState(false);
  const [waiterAssignmentsEnabled, setWaiterAssignmentsEnabled] = useState(false);
  const [acceptOrders, setAcceptOrders] = useState(true);
  const save = useMutation({
    mutationFn: () =>
      apiClient<Status>(endpoint, {
        method: "POST",
        body: JSON.stringify({
          ...details,
          gstin: details.gstin || null,
          billing,
          acceptOrders,
          waiterAssignmentsEnabled,
          cancellationReviewEnabled,
        }),
      }),
    onSuccess: (result) => {
      client.setQueriesData({ queryKey: ["restaurant-onboarding", user?.restaurantId] }, result);
      finishSetup(result.name);
    },
  });
  const fields = [
    ["name", "Restaurant name", 255, "text"],
    ["address", "Restaurant address", 500, "text"],
    ["phone", "Contact phone", 50, "tel"],
    ["email", "Contact email", 255, "email"],
    ["gstin", "GSTIN (optional)", 15, "text"],
  ] as const;
  const titles = ["Set up your restaurant", "Configure billing", "Review your settings"];
  const go = (next: number) => {
    save.reset();
    setStep(next);
    window.scrollTo(0, 0);
  };
  return (
    <>
      {initial.trialEndDateUtc && <p className="mb-4 rounded-xl border bg-primary/5 p-3">Your free Premium trial ends {new Date(initial.trialEndDateUtc).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} (IST). It lasts one calendar month from tenant creation. No automatic charges. Contact Tablo to choose a paid plan afterwards.</p>}
      <ol aria-label="Setup progress" className="mb-5 grid grid-cols-3 gap-2">{titles.map((title, index) => <li key={title} aria-current={index === step ? "step" : undefined} className={`rounded-lg border px-2 py-3 text-xs ${index === step ? "border-primary bg-primary-soft text-primary" : "text-muted-foreground"}`}><span className="mb-1 block font-semibold">{index < step ? "✓" : index + 1}</span>{title}</li>)}</ol><p className="sr-only">Step {step + 1} of 3</p>
      <h1 className="mb-5 mt-1 text-2xl font-bold tracking-tight">{titles[step]}</h1>
      <form
        key={step}
        onSubmit={(event) => {
          event.preventDefault();
          if (step < 2) go(step + 1);
          else if (!save.isPending) save.mutate();
        }}
      >
        <fieldset className="space-y-4" disabled={save.isPending}>
          {step === 0 &&
            fields.map(([key, label, length, type]) => (
              <label key={key} className="block">
                {label}
                <input
                  className={input}
                  type={type}
                  maxLength={length}
                  required={key !== "gstin"}
                  pattern={
                    key === "gstin"
                      ? "[A-Za-z0-9]{15}"
                      : key === "phone"
                        ? "\\+?[0-9][0-9 \\-]{5,48}[0-9]"
                        : type === "text"
                          ? ".*\\S.*"
                          : undefined
                  }
                  title={
                    key === "gstin"
                      ? "Enter a 15-character GSTIN"
                      : key === "phone"
                        ? "Use digits, spaces, hyphens and an optional leading +"
                        : undefined
                  }
                  value={details[key]}
                  onChange={(e) =>
                    setDetails({
                      ...details,
                      [key]: key === "gstin" ? e.target.value.toUpperCase() : e.target.value,
                    })
                  }
                />
              </label>
            ))}
          {step === 1 && (
            <BillingFields
              setup
              menu={[]}
              profile={billing}
              change={(values) => setBilling({ ...billing, ...values })}
            />
          )}
          {step === 2 && (
            <>
              <dl className="space-y-3 break-words">
                {fields.map(([key, label]) => (
                  <div key={key}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd>{details[key] || "Not provided"}</dd>
                  </div>
                ))}
                <div>
                  <dt className="text-xs text-muted-foreground">Food pricing</dt>
                  <dd>
                    {billing.mode === "None"
                      ? "No GST"
                      : billing.mode + " · " + billing.rate + "% GST"}
                  </dd>
                </div>
                {[
                  ["Legal business name", billing.legalName],
                  ["Registered address", billing.registeredAddress],
                  ["State or union territory", billing.registeredState],
                  ["Business registration", billing.businessRegistration],
                  ["FSSAI", billing.fssaiNumber],
                  [
                    "Tax breakdown",
                    billing.mode === "None"
                      ? null
                      : billing.taxDisplay === "IntraState"
                        ? "CGST and SGST"
                        : billing.taxDisplay === "InterState"
                          ? "IGST"
                          : "Combined",
                  ],
                  ["Receipt footer", billing.receiptFooter],
                  ["Print contact details", billing.showContact === false ? "No" : "Yes"],
                ].map(
                  ([label, value]) =>
                    value && (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ),
                )}
                <div>
                  <dt className="text-xs text-muted-foreground">Payments</dt>
                  <dd>{(billing.paymentMethods ?? ["Cash", "UPI", "Card"]).join(", ")}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Bill prefix</dt>
                  <dd>{billing.billPrefix}</dd>
                </div>
              </dl>
              <WaiterPreference
                checked={waiterAssignmentsEnabled}
                change={setWaiterAssignmentsEnabled}
              />
              <CancellationPreference
                checked={cancellationReviewEnabled}
                change={setCancellationReviewEnabled}
              />
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={acceptOrders}
                  onChange={(e) => setAcceptOrders(e.target.checked)}
                />
                Accept orders after setup
              </label>
              <p className="text-muted-foreground">
                You can change these choices in Restaurant Settings.
              </p>
            </>
          )}
          {save.isError && (
            <p role="alert" className="text-destructive">
              {save.error.message} Review your details or refresh if another administrator finished
              setup.
            </p>
          )}
          <div className="flex items-center justify-between gap-3 pt-3">
            {step > 0 && (
              <button type="button" onClick={() => go(step - 1)}>
                Back
              </button>
            )}
            <button className={primary} type="submit">
              {step < 2 ? "Continue" : save.isPending ? "Saving…" : "Finish setup"}
            </button>
          </div>
        </fieldset>
      </form>
    </>
  );
}

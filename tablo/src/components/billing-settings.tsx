import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/services/apiClient";
import { canSelectPricing, foodQuote, taxParts, type BillingProfile } from "@/lib/billing";
import { formatINR } from "@/lib/mock-data";

const input = "mt-1 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm";
const modes = {
  Legacy: "Keep original 5% calculation",
  Exclusive: "Add GST to menu prices",
  Inclusive: "Menu prices include GST",
  None: "No GST",
};

const companyFields = [
  ["legalName", "Legal business name", 150],
  ["registeredAddress", "Registered address", 400],
  ["registeredState", "State or union territory", 60],
  ["businessRegistration", "Business registration number", 50],
  ["fssaiNumber", "FSSAI number (14 digits)", 14],
] as const;
const methods = ["Cash", "UPI", "Card"];

export function BillingSettings({
  restaurantId,
  menu,
  onDirtyChange,
}: {
  restaurantId: string;
  menu: { id: string; name: string }[];
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const endpoint = "/restaurants/" + restaurantId + "/settings/billing";
  const client = useQueryClient();
  const queryKey = ["billing-profile", restaurantId];
  const saved = useQuery({
    queryKey,
    queryFn: () => apiClient<BillingProfile>(endpoint),
    retry: false,
  });
  const [draft, setDraft] = useState<BillingProfile | null>(null);
  useEffect(() => {
    onDirtyChange?.(draft !== null);
  }, [draft, onDirtyChange]);
  const save = useMutation({
    mutationFn: (body: BillingProfile) =>
      apiClient<BillingProfile>(endpoint, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: (data) => {
      client.setQueryData(queryKey, data);
      void client.invalidateQueries({ queryKey: ["food-pricing", restaurantId] });
      setDraft(null);
    },
  });
  const profile = draft ?? saved.data;
  if (!profile)
    return (
      <p role="status" className="text-sm">
        {saved.isError ? "Could not load billing settings." : "Loading billing settings…"}
      </p>
    );

  const change = (values: Partial<BillingProfile>) => {
    save.reset();
    setDraft({ ...profile, ...values });
  };
  return (
    <form
      className="border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft && !save.isPending) save.mutate(draft);
      }}
    >
      <fieldset disabled={save.isPending} className="space-y-3 text-sm">
        <BillingFields profile={profile} menu={menu} change={change} />
        <button
          className="w-full rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          disabled={!draft || save.isPending}
        >
          {save.isPending ? "Saving…" : "Save billing settings"}
        </button>
        {save.isSuccess && <p role="status">Billing settings saved for new bills.</p>}
        {save.isError && (
          <p role="alert" className="text-destructive">
            Billing settings could not be saved. Check the values and try again.
          </p>
        )}
      </fieldset>
    </form>
  );
}

export function BillingFields({
  profile,
  change,
  menu,
  setup = false,
}: {
  profile: BillingProfile;
  change: (values: Partial<BillingProfile>) => void;
  menu: { id: string; name: string }[];
  setup?: boolean;
}) {
  const editable = profile.mode === "Exclusive" || profile.mode === "Inclusive";
  const enabled = profile.paymentMethods ?? methods;
  const rates = profile.itemRates ?? {};
  const example = foodQuote(250, profile, "dineIn");
  return (
    <>
      <legend className="font-semibold">GST and billing</legend>
      <p className="text-xs text-muted-foreground">
        Changes apply to new bills only. Open bills and saved receipts keep their original pricing
        and numbers.
      </p>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-medium">Business registration</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          Optional details printed on new bills.{" "}
          {!setup && "Save your GSTIN in the bill header above."}
        </p>
        {companyFields.map(([key, label, length]) => (
          <label key={key} className="mt-3 block">
            {label}
            <input
              className={input}
              maxLength={length}
              value={profile[key] ?? ""}
              pattern={
                key === "fssaiNumber"
                  ? "[0-9]{14}"
                  : key === "businessRegistration"
                    ? "[A-Za-z0-9.\\/\\-]+"
                    : undefined
              }
              onChange={(e) => change({ [key]: e.target.value || null })}
            />
          </label>
        ))}
      </details>
      <label className="block">
        Food pricing
        <select
          className={input}
          value={profile.mode}
          onChange={(event) => {
            const mode = event.target.value as BillingProfile["mode"];
            if (!canSelectPricing(profile, mode)) return;
            change({
              mode,
              rate: mode === "None" ? 0 : mode === "Legacy" ? 5 : profile.rate || 5,
            });
          }}
        >
          {Object.entries(modes).map(([value, label]) => (
            <option key={value} value={value} disabled={!canSelectPricing(profile, value)}>
              {label}
            </option>
          ))}
        </select>
        {!canSelectPricing(profile, "None") && (
          <span className="mt-1 block text-sm text-muted-foreground">
            Remove item GST rates below before switching to No GST or the original 5% calculation.
          </span>
        )}
      </label>
      <p className="text-xs text-muted-foreground">
        Use the GST treatment confirmed by your accountant. Hotel star ratings do not determine GST.
        Common restaurant-service rates are 5% outside specified premises and 18% at specified
        premises; eligibility and input tax credit rules apply. Use No GST only where appropriate.
      </p>
      {editable && (
        <div className="flex gap-2" aria-label="Common restaurant GST rates">
          {[5, 18].map((rate) => (
            <button
              key={rate}
              type="button"
              className="rounded-lg border px-3 py-2 text-xs"
              onClick={() => change({ rate })}
            >
              Use {rate}% GST
            </button>
          ))}
        </div>
      )}
      {editable && (
        <label className="block">
          GST rate (%)
          <input
            className={input}
            type="number"
            inputMode="decimal"
            required
            min="0.01"
            max="100"
            step="0.01"
            value={profile.rate || ""}
            onChange={(event) => change({ rate: Number(event.target.value) })}
          />
        </label>
      )}
      <p className="text-xs text-muted-foreground">
        {profile.mode === "Legacy"
          ? "Dine-in GST rounds to rupees. Parcel and storefront GST round to paise."
          : profile.mode === "None"
            ? "Food and parcel packaging tax are disabled. Check your bill header separately."
            : "GST rounds to paise. Parcel packaging uses its own tax settings."}
      </p>
      {profile.mode !== "None" && (
        <label className="block">
          Tax breakdown on bills
          <select
            className={input}
            value={profile.taxDisplay ?? "Combined"}
            onChange={(e) => change({ taxDisplay: e.target.value as BillingProfile["taxDisplay"] })}
          >
            <option value="Combined">Combined tax</option>
            <option value="IntraState">CGST and SGST</option>
            <option value="InterState">IGST</option>
          </select>
          <span className="text-xs text-muted-foreground">
            Choose the applicable treatment for this restaurant. Tablo does not infer it from
            customer addresses.
          </span>
        </label>
      )}
      {editable && !setup && (
        <details className="rounded-xl border p-3">
          <summary className="cursor-pointer font-medium">
            Item GST rates ({Object.keys(rates).length})
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">
            Items without an override use the default rate. Enter 0 for a zero-rated item.
          </p>
          <select
            className={input}
            aria-label="Add item rate"
            value=""
            onChange={(e) => change({ itemRates: { ...rates, [e.target.value]: profile.rate } })}
          >
            <option disabled value="">
              Choose a menu item
            </option>
            {menu
              .filter((item) => !(item.id in rates))
              .map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
          {Object.entries(rates).map(([id, rate]) => (
            <div key={id} className="mt-2 grid grid-cols-[5rem_1fr_auto] items-center gap-2">
              <label className="contents">
                <span className="col-span-3 min-w-0 break-words">
                  {menu.find((i) => i.id === id)?.name ?? "Unavailable item"}
                </span>
                <input
                  type="number"
                  required
                  className="w-20 rounded-lg border bg-card p-2"
                  min="0"
                  step="0.01"
                  max="100"
                  value={rate}
                  onChange={(e) =>
                    change({ itemRates: { ...rates, [id]: Number(e.target.value) } })
                  }
                />{" "}
                %
              </label>
              <button
                type="button"
                className="text-xs underline"
                onClick={() => {
                  const next = { ...rates };
                  delete next[id];
                  change({ itemRates: next });
                }}
              >
                Remove
              </button>
            </div>
          ))}
        </details>
      )}
      <div className="rounded-xl bg-muted p-3 text-xs" aria-live="polite">
        <p className="mb-2 font-medium">Sample dine-in bill · ₹250 menu price</p>
        <div className="flex justify-between">
          <span>Before tax</span>
          {formatINR(example.net)}
        </div>
        {taxParts(example.tax, profile.taxDisplay).map(([name, value]) => (
          <div className="flex justify-between" key={name}>
            <span>{name}</span>
            {formatINR(value)}
          </div>
        ))}
        <div className="mt-1 flex justify-between font-semibold">
          <span>Total</span>
          {formatINR(example.total)}
        </div>
      </div>
      <fieldset>
        <legend className="font-medium">Accepted counter payments</legend>
        <div className="my-2 flex flex-wrap gap-4">
          {methods.map((method) => (
            <label className="flex items-center gap-2" key={method}>
              <input
                type="checkbox"
                checked={enabled.includes(method)}
                disabled={enabled.length === 1 && enabled.includes(method)}
                onChange={(e) =>
                  change({
                    paymentMethods: e.target.checked
                      ? [...enabled, method]
                      : enabled.filter((m) => m !== method),
                  })
                }
              />
              {method}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Keep at least one method. Mixed payments use the selected methods.
        </p>
      </fieldset>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={profile.showContact !== false}
          onChange={(e) => change({ showContact: e.target.checked })}
        />
        Print restaurant phone and email
      </label>
      <label className="block">
        Bill number prefix
        <input
          className={input}
          value={profile.billPrefix}
          required
          maxLength={12}
          pattern="[A-Z0-9]{1,12}"
          title="Use letters and digits only"
          onChange={(event) => change({ billPrefix: event.target.value.toUpperCase() })}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        Example {profile.billPrefix}-0001. Your current sequence continues.
      </p>
      <label className="block">
        Printed receipt footer
        <input
          className={input}
          maxLength={120}
          value={profile.receiptFooter ?? ""}
          placeholder="Thank you for dining with us."
          onChange={(event) => change({ receiptFooter: event.target.value || null })}
        />
      </label>
    </>
  );
}

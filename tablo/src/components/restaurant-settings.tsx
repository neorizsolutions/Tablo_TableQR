import { NotificationPreferences } from "./notification-preferences";
import { apiClient, API_BASE_URL } from "@/services/apiClient";
import { useState, type FormEvent, type ReactNode } from "react";
import { useBlocker } from "@tanstack/react-router";
import { toast } from "sonner";
import { useSettings } from "@/hooks/use-settings";
import { BillingSettings } from "./billing-settings";
import { WaiterSettings } from "./waiter-orders";
import { CancellationSettings } from "./cancellation-review";
import { KitchenPrintingSettingsModal } from "./kitchen-printing-settings";
import { confirmAction } from "@/lib/confirmation";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { googleReviewLink } from "@/lib/google-review-link";

type Profile = {
  googleReviewUrl: string;
  city: string;
  state: string;
  pinCode: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
};

export function RestaurantSettings({
  restaurantId,
  employeeId,
  menu,
  resources,
}: {
  restaurantId: string;
  employeeId?: string;
  menu: { id: string; name: string }[];
  resources?: ReactNode;
}) {
  const {
    settings,
    isLoading,
    error,
    updateAcceptingOrders,
    isUpdating,
    updateProfile,
    isUpdatingProfile,
    refetch,
  } = useSettings(restaurantId);
  const [draft, setDraft] = useState<Profile | null>(null);
  const [billingDirty, setBillingDirty] = useState(false);
  const [logoSaving, setLogoSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const dirty = draft !== null || billingDirty;
  useBlocker({
    shouldBlockFn: async ({ current, next }) =>
      !(
        current.pathname === next.pathname &&
        JSON.stringify(current.search) === JSON.stringify(next.search)
      ) &&
      dirty &&
      !(await confirmAction({
        title: "Leave unsaved settings?",
        description: "Your unsaved profile or billing changes will be discarded.",
        confirmLabel: "Discard changes",
        destructive: true,
      })),
    enableBeforeUnload: dirty,
  });
  const profile = draft ?? {
    googleReviewUrl: settings?.googleReviewUrl ?? "",
    city: settings?.city ?? "",
    state: settings?.state ?? "",
    pinCode: settings?.pinCode ?? "",
    name: settings?.restaurantName ?? "",
    address: settings?.restaurantAddress ?? "",
    phone: settings?.restaurantContactPhone ?? "",
    email: settings?.restaurantContactEmail ?? "",
    gstin: settings?.restaurantGstin ?? "",
  };
  const change = (key: keyof Profile, value: string) => setDraft({ ...profile, [key]: value });
  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (isUpdatingProfile) return;
    if (profile.googleReviewUrl.trim() && !googleReviewLink(profile.googleReviewUrl)) {
      toast.error("Enter a valid HTTPS Google review or Google Maps link.");
      return;
    }
    try {
      await updateProfile({
        googleReviewUrl: googleReviewLink(profile.googleReviewUrl) ?? "",
        city: profile.city.trim(),
        state: profile.state.trim(),
        pinCode: profile.pinCode.trim(),
        restaurantName: profile.name.trim() || null,
        restaurantAddress: profile.address.trim() || null,
        restaurantContactPhone: profile.phone.trim() || null,
        restaurantContactEmail: profile.email.trim() || null,
        restaurantGstin: profile.gstin.trim().toUpperCase() || null,
      });
      setDraft(null);
      toast.success("Restaurant profile saved");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not save restaurant profile");
    }
  }
  async function toggleOrders() {
    if (!settings || isUpdating) return;
    try {
      await updateAcceptingOrders(!settings.isAcceptingOrders);
      toast.success(settings.isAcceptingOrders ? "Orders paused" : "Accepting orders again");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not update order preferences");
    }
  }
  if (isLoading)
    return (
      <p role="status" className="py-8 text-sm text-muted-foreground">
        Loading restaurant settings…
      </p>
    );
  if (error || !settings)
    return (
      <p role="alert" className="py-8 text-sm text-destructive">
        Restaurant settings could not load.{" "}
        <button type="button" className="underline" onClick={() => void refetch()}>
          Try again
        </button>
      </p>
    );
  return (
    <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-[190px_minmax(0,1fr)]">
      <nav
        aria-label="Settings sections"
        className="flex flex-wrap content-start gap-1 lg:sticky lg:top-4 lg:flex-col lg:self-start"
      >
        {[
          ["profile", "Restaurant profile"],
          ["billing", "GST & billing"],
          ["orders", "Order preferences"],
          ["printing", "Kitchen & printing"],
          ...(employeeId ? [["notifications", "Notifications"]] : []),
        ].map(([id, label]) => (
          <a
            key={id}
            href={`#settings-${id}`}
            className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {label}
          </a>
        ))}
        {resources && (
          <>
            <a
              href="#settings-access"
              className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
            >
              Staff & permissions
            </a>
            <a
              href="#settings-account"
              className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
            >
              Subscription & account
            </a>
          </>
        )}
        {dirty && (
          <p role="status" className="p-3 text-xs text-warning">
            You have unsaved changes.
          </p>
        )}
      </nav>
      <div className="min-w-0 max-w-4xl space-y-6">
        <section id="settings-profile" className="scroll-mt-4 rounded-xl border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Restaurant profile</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Business details shown on customer bills and receipts.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {settings?.logoUrl && (
              <img
                alt="Restaurant logo"
                className="size-16 rounded-lg border object-contain"
                src={
                  settings.logoUrl.startsWith("/")
                    ? new URL(API_BASE_URL).origin + settings.logoUrl
                    : settings.logoUrl
                }
              />
            )}
            <label className="text-sm">
              Restaurant logo (PNG, JPEG, WebP; up to 2 MB)
              <input
                aria-label="Upload restaurant logo"
                className="mt-2 block max-w-full"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={logoSaving}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2000000) {
                    toast.error("Choose an image up to 2 MB.");
                    return;
                  }
                  const body = new FormData();
                  body.append("file", file);
                  setLogoSaving(true);
                  try {
                    await apiClient(`/restaurants/${restaurantId}/settings/logo`, {
                      method: "POST",
                      body,
                    });
                    await refetch();
                    toast.success("Logo updated.");
                  } catch {
                    toast.error("Could not upload logo. Check its size and image type.");
                  } finally {
                    setLogoSaving(false);
                    event.target.value = "";
                  }
                }}
              />
            </label>
            {settings?.logoUrl && (
              <Button
                variant="outline"
                disabled={logoSaving}
                onClick={async () => {
                  setLogoSaving(true);
                  try {
                    await apiClient(`/restaurants/${restaurantId}/settings/logo`, {
                      method: "DELETE",
                    });
                    await refetch();
                  } catch {
                    toast.error("Could not remove logo.");
                  } finally {
                    setLogoSaving(false);
                  }
                }}
              >
                Remove logo
              </Button>
            )}
          </div>
          <form onSubmit={(event) => void saveProfile(event)} className="mt-5 space-y-4">
            <fieldset disabled={isUpdatingProfile} className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm sm:col-span-2">
                Restaurant name
                <Input
                  required
                  maxLength={150}
                  value={profile.name}
                  onChange={(e) => change("name", e.target.value)}
                  autoComplete="organization"
                />
              </label>
              <label className="space-y-1.5 text-sm sm:col-span-2">
                Address
                <Input
                  maxLength={400}
                  value={profile.address}
                  onChange={(e) => change("address", e.target.value)}
                  autoComplete="street-address"
                />
              </label>
              {(
                [
                  ["city", "City", "address-level2"],
                  ["state", "State", "address-level1"],
                  ["pinCode", "PIN code", "postal-code"],
                ] as const
              ).map(([key, label, autocomplete]) => (
                <label key={key} className="space-y-1.5 text-sm">
                  {label}
                  <Input
                    aria-label={label}
                    value={profile[key]}
                    maxLength={key === "pinCode" ? 6 : 100}
                    inputMode={key === "pinCode" ? "numeric" : "text"}
                    pattern={key === "pinCode" ? "[1-9][0-9]{5}" : undefined}
                    autoComplete={autocomplete}
                    onChange={(e) => change(key, e.target.value)}
                  />
                </label>
              ))}
              <label className="space-y-1.5 text-sm sm:col-span-2">
                Google review link
                <Input
                  aria-label="Google review link"
                  type="url"
                  maxLength={2048}
                  placeholder="https://g.page/r/your-business/review"
                  value={profile.googleReviewUrl}
                  onChange={(event) => change("googleReviewUrl", event.target.value)}
                  aria-describedby="google-review-help"
                />
                <span id="google-review-help" className="block text-xs text-muted-foreground">
                  Paste the link from Google Business Profile → Read reviews → Get more reviews.
                  Customers see it on their bill. Leave blank to hide the button.
                </span>
              </label>
              <p className="break-all text-xs text-muted-foreground sm:col-span-2">
                Restaurant ID: {restaurantId}
              </p>
              <label className="space-y-1.5 text-sm">
                Contact phone
                <Input
                  type="tel"
                  maxLength={30}
                  value={profile.phone}
                  onChange={(e) => change("phone", e.target.value)}
                  autoComplete="tel"
                />
              </label>
              <label className="space-y-1.5 text-sm">
                Contact email
                <Input
                  type="email"
                  maxLength={150}
                  value={profile.email}
                  onChange={(e) => change("email", e.target.value)}
                  autoComplete="email"
                />
              </label>
              <label className="space-y-1.5 text-sm sm:col-span-2">
                GSTIN (optional)
                <Input
                  maxLength={15}
                  pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]"
                  title="Enter a valid 15-character GSTIN"
                  value={profile.gstin}
                  onChange={(e) => change("gstin", e.target.value.toUpperCase())}
                />
              </label>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!draft || isUpdatingProfile}>
                {isUpdatingProfile ? "Saving…" : "Save profile"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!draft || isUpdatingProfile}
                onClick={() => setDraft(null)}
              >
                Discard profile changes
              </Button>
            </div>
          </form>
        </section>
        {employeeId && (
          <section
            id="settings-notifications"
            className="scroll-mt-4 rounded-xl border bg-card p-4 sm:p-6"
          >
            <h2 className="text-lg font-semibold">Notifications</h2>
            <NotificationPreferences restaurantId={restaurantId} employeeId={employeeId} />
          </section>
        )}
        <section id="settings-billing" className="scroll-mt-4 rounded-xl border bg-card p-4 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold">GST & billing</h2>
          <BillingSettings
            restaurantId={restaurantId}
            menu={menu}
            onDirtyChange={setBillingDirty}
          />
        </section>
        <section
          id="settings-orders"
          className="scroll-mt-4 space-y-4 rounded-xl border bg-card p-4 sm:p-6"
        >
          <h2 className="text-lg font-semibold">Order preferences</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Customer ordering</p>
              <p className="mt-1 text-xs text-muted-foreground">
                When paused, customers can browse but cannot place new orders. Changes save
                immediately.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              role="switch"
              aria-checked={settings.isAcceptingOrders}
              aria-label="Accepting customer orders"
              disabled={isUpdating}
              onClick={() => void toggleOrders()}
            >
              {isUpdating
                ? "Updating…"
                : settings.isAcceptingOrders
                  ? "Accepting orders"
                  : "Orders paused"}
            </Button>
          </div>
          <CancellationSettings restaurantId={restaurantId} />
          <WaiterSettings restaurantId={restaurantId} />
        </section>
        <section
          id="settings-printing"
          className="scroll-mt-4 rounded-xl border bg-card p-4 sm:p-6"
        >
          <h2 className="text-lg font-semibold">Kitchen & printing</h2>
          <p className="my-3 text-sm text-muted-foreground">
            Manage stations, category routing, printers, print agents and existing test tools.
          </p>
          <Button variant="outline" onClick={() => setPrinting(true)}>
            Open kitchen & printing
          </Button>
        </section>
        {resources}
      </div>
      {printing && (
        <KitchenPrintingSettingsModal
          restaurantId={restaurantId}
          onClose={() => setPrinting(false)}
        />
      )}
    </div>
  );
}

import { CollectionState } from "@/components/workspace-ui";
import { confirmAction } from "@/lib/confirmation";
import type { StorefrontOrderItem } from "@/services/storefront";
import { useFoodPricing } from "@/hooks/use-food-pricing";
import { menuQuote } from "@/lib/billing";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import {
  ShoppingBag,
  Clock,
  MapPin,
  UtensilsCrossed,
  CheckCircle2,
  Calendar,
  AlertCircle,
  Truck,
  ArrowRight,
  ShieldCheck,
  ExternalLink,
  Copy,
} from "lucide-react";
import { formatINR } from "@/lib/mock-data";
import {
  storefrontApi,
  type StorefrontOutletSummary,
  type StorefrontCheckoutResponse,
} from "@/services/storefront";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export function StorefrontOrdering() {
  const [selectedOutletId, setSelectedOutletId] = useState("");
  const [channel, setChannel] = useState<"DirectDelivery" | "TakeawayPickup" | "DineInDirect">(
    "DirectDelivery",
  );
  const [timing, setTiming] = useState<"Immediate" | "Scheduled">("Immediate");
  const [scheduledTime, setScheduledTime] = useState("");

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"UpiOnline" | "PayOnDelivery">("UpiOnline");

  const [cartItems, setCartItems] = useState<StorefrontOrderItem[]>([]);
  const [menuSearch, setMenuSearch] = useState("");

  const [checkoutResult, setCheckoutResult] = useState<StorefrontCheckoutResponse | null>(null);

  const outletsQuery = useQuery({
    queryKey: ["storefront-outlets"],
    queryFn: () => storefrontApi.getOutlets(),
  });

  const availableOutlets = outletsQuery.data || [];
  const outlet =
    availableOutlets.find((o) => o.outletId === selectedOutletId) || availableOutlets[0];
  const menuQuery = useQuery({
    queryKey: ["storefront-menu", outlet?.outletId],
    queryFn: () => storefrontApi.getMenu(outlet!.outletId),
    enabled: !!outlet?.outletId,
  });

  const subtotal = cartItems.reduce((s, item) => {
    const modTotal = (item.modifiers || []).reduce((ms, m) => ms + m.priceDelta, 0);
    return s + (item.unitPrice + modTotal) * item.quantity;
  }, 0);

  const pricing = useFoodPricing(outlet?.restaurantId ?? "");
  const food =
    pricing.data &&
    menuQuote(
      cartItems.map((item) => ({
        id: /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(item.menuItemId)
          ? item.menuItemId
          : (Object.entries(pricing.data?.itemNames ?? {}).find(
              ([, name]) => name.toLowerCase() === item.name.trim().toLowerCase(),
            )?.[0] ?? item.menuItemId),
        amount:
          item.quantity *
          (item.unitPrice + (item.modifiers ?? []).reduce((s, m) => s + m.priceDelta, 0)),
      })),
      pricing.data,
      "storefront",
    );
  const deliveryFee =
    cartItems.length > 0 && channel === "DirectDelivery"
      ? subtotal >= (outlet?.freeDeliveryAboveAmount ?? Infinity)
        ? 0
        : (outlet?.deliveryBaseFee ?? 0)
      : 0;
  const packagingFee =
    cartItems.length && (channel === "TakeawayPickup" || channel === "DirectDelivery") ? 15 : 0;
  const totalPayable = (food?.total ?? 0) + deliveryFee + packagingFee;
  const meetsMinOrder = subtotal >= (outlet?.minOrderAmount ?? Infinity);
  const canPlaceImmediate = !!outlet?.isOpenNow && !outlet?.isTemporarilyClosed;

  const checkoutMutation = useMutation({
    mutationFn: (idempotencyKey: string) =>
      storefrontApi.checkout({
        outletId: outlet!.outletId,
        orderChannel: channel,
        fulfillmentTiming: timing,
        scheduledForUtc: timing === "Scheduled" ? new Date(scheduledTime).toISOString() : undefined,
        customerName,
        customerPhone,
        deliveryAddress: channel === "DirectDelivery" ? customerAddress : undefined,
        items: cartItems,
        paymentMethod,
        idempotencyKey,
      }),
    onSuccess: (data) => {
      setCheckoutResult(data);
      if (data.isReplay) {
        toast.info(`Retrieved existing order #${data.orderNumber} (Idempotent response)`);
      } else {
        toast.success(`Storefront order #${data.orderNumber} placed successfully!`);
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to place order.");
    },
  });

  const handlePlaceOrder = () => {
    for (const item of cartItems) {
      const dish = menuQuery.data?.find((d) => d.id === item.menuItemId);
      if (!dish) {
        toast.error("Refresh the menu before checkout.");
        return;
      }
      for (const group of dish.modifierGroups ?? []) {
        const count = group.options.filter((option) =>
          item.modifiers?.some((m) => m.modifierOptionId === option.id),
        ).length;
        if (count < group.minSelections || count > group.maxSelections) {
          toast.error(
            `Choose ${group.minSelections}�${group.maxSelections} options for ${group.name}.`,
          );
          return;
        }
      }
    }
    if (
      !outlet ||
      !cartItems.length ||
      !customerName.trim() ||
      !/^[+0-9 ()-]{7,20}$/.test(customerPhone) ||
      (channel === "DirectDelivery" && !customerAddress.trim())
    ) {
      toast.error("Add menu items and complete your contact and delivery details.");
      return;
    }
    if (
      timing === "Scheduled" &&
      (!scheduledTime ||
        !Number.isFinite(Date.parse(scheduledTime)) ||
        Date.parse(scheduledTime) <= Date.now())
    ) {
      toast.error("Choose a future pickup time.");
      return;
    }
    if (!meetsMinOrder) {
      toast.error(
        `Minimum order amount is ${formatINR(outlet.minOrderAmount)}. Please add more items.`,
      );
      return;
    }
    if (timing === "Immediate" && !canPlaceImmediate) {
      toast.error(
        "This outlet is currently closed. Please select 'Schedule for Later' during operating hours.",
      );
      return;
    }
    // Generate durable key for submission
    const key = `idem-storefront-${customerPhone}-${subtotal}-${cartItems.length}`;
    checkoutMutation.mutate(key);
  };

  if (outletsQuery.isLoading || outletsQuery.isError)
    return (
      <CollectionState
        loading={outletsQuery.isLoading}
        error={outletsQuery.isError}
        noun="outlets"
        retry={() => void outletsQuery.refetch()}
      />
    );
  if (!outlet) {
    return (
      <div className="mx-auto max-w-xl text-center py-16 px-4 space-y-4">
        <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
          <UtensilsCrossed className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-bold font-display">No Outlets Available</h2>
        <p className="text-sm text-muted-foreground">
          There are currently no published restaurant outlets accepting online orders in this
          location. Please check back later.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4">
      {/* Brand Header */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Badge variant="outline" className="bg-primary/10 text-primary">
              Official Digital Storefront
            </Badge>
            {outlet.isTemporarilyClosed ? (
              <Badge variant="destructive" className="text-xs">
                Temporarily Closed
              </Badge>
            ) : outlet.isOpenNow ? (
              <Badge className="bg-emerald-600 text-white text-xs">Open Now</Badge>
            ) : (
              <Badge variant="secondary" className="text-warning bg-warning/10 text-xs">
                Closed Now
              </Badge>
            )}
          </div>
          <h2 className="text-2xl font-bold font-display">{outlet.name}</h2>
          <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5" /> {outlet.address} · {outlet.operatingHours}
          </p>
          {outlet.isTemporarilyClosed && outlet.closureReason && (
            <p className="text-xs text-destructive font-medium mt-1">
              Notice: {outlet.closureReason}
            </p>
          )}
        </div>

        {availableOutlets.length > 1 && (
          <div className="flex items-center gap-2">
            <select
              value={outlet.outletId}
              aria-label="Choose restaurant outlet"
              onChange={async (event) => {
                const id = event.target.value;
                if (
                  cartItems.length &&
                  !(await confirmAction({
                    title: "Change restaurant outlet?",
                    description:
                      "Your current cart will be cleared because menus belong to each outlet.",
                    confirmLabel: "Change outlet",
                  }))
                )
                  return;
                setCartItems([]);
                setSelectedOutletId(id);
              }}
              className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-semibold"
            >
              {availableOutlets.map((o) => (
                <option key={o.outletId} value={o.outletId}>
                  {o.name} {o.isOpenNow ? "· Open" : "· Closed"}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!checkoutResult ? (
        <div className="grid gap-6 md:grid-cols-3">
          {/* Channel and Fulfillment Settings */}
          <div className="md:col-span-2 space-y-4">
            <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
              <h3 className="font-bold text-sm">1. Delivery or Pickup Channel</h3>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "DirectDelivery", label: "Direct Delivery", icon: Truck },
                    { id: "TakeawayPickup", label: "Takeaway Pickup", icon: ShoppingBag },
                    { id: "DineInDirect", label: "Dine-In Order", icon: UtensilsCrossed },
                  ] as const
                ).map((c) => {
                  const Icon = c.icon;
                  const isSelected = channel === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setChannel(c.id)}
                      className={`flex flex-col items-center gap-2 p-3 rounded-2xl border text-xs font-semibold transition ${
                        isSelected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-secondary/20 hover:bg-secondary/40 text-muted-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{c.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t">
                <h4 className="text-xs font-semibold mb-2">Fulfillment Window</h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setTiming("Immediate")}
                    className={`flex-1 p-2 rounded-xl border text-xs font-medium ${
                      timing === "Immediate"
                        ? "border-primary bg-primary/10 text-primary font-bold"
                        : "border-border"
                    }`}
                  >
                    Immediate (~{outlet.leadTimeMinutes} mins)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTiming("Scheduled")}
                    className={`flex-1 p-2 rounded-xl border text-xs font-medium ${
                      timing === "Scheduled"
                        ? "border-primary bg-primary/10 text-primary font-bold"
                        : "border-border"
                    }`}
                  >
                    Schedule for Later
                  </button>
                </div>
                {timing === "Scheduled" && (
                  <div className="mt-2">
                    <Input
                      type="datetime-local"
                      value={scheduledTime}
                      onChange={(e) => setScheduledTime(e.target.value)}
                      className="text-xs"
                    />
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Operating hours: {outlet.operatingHours} (Min lead time:{" "}
                      {outlet.leadTimeMinutes} mins)
                    </p>
                  </div>
                )}
                {timing === "Immediate" && !canPlaceImmediate && (
                  <div className="mt-2 flex items-center gap-1.5 p-2 rounded-xl bg-warning/10 text-warning text-xs font-medium">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>
                      This outlet is currently closed. Please choose "Schedule for Later" during
                      operating hours ({outlet.operatingHours}).
                    </span>
                  </div>
                )}
              </div>
            </div>

            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h3 className="text-sm font-semibold">Choose your food</h3>
              <Input
                type="search"
                aria-label="Search storefront menu"
                placeholder="Search dishes or categories"
                value={menuSearch}
                onChange={(event) => setMenuSearch(event.target.value)}
              />
              <CollectionState
                loading={menuQuery.isLoading}
                error={menuQuery.isError}
                empty={!menuQuery.data?.length}
                noun="menu items"
                retry={() => void menuQuery.refetch()}
              />
              <div className="grid gap-2 sm:grid-cols-2">
                {menuQuery.data
                  ?.filter((item) =>
                    `${item.name} ${item.category}`
                      .toLowerCase()
                      .includes(menuSearch.trim().toLowerCase()),
                  )
                  .map((item) => (
                    <article
                      key={item.id}
                      className="flex min-w-0 items-center justify-between gap-3 rounded-lg border p-3"
                    >
                      <div className="min-w-0">
                        <h4 className="break-words text-sm font-semibold">{item.name}</h4>
                        <p className="text-xs text-muted-foreground">
                          {item.category} · {formatINR(item.price)}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Add ${item.name}`}
                        onClick={() =>
                          setCartItems((current) => [
                            ...current,
                            {
                              menuItemId: item.id,
                              name: item.name,
                              quantity: 1,
                              unitPrice: item.price,
                              modifiers: [],
                              cookingNotes: "",
                            },
                          ])
                        }
                      >
                        Add
                      </Button>
                    </article>
                  ))}
              </div>
            </section>
            {/* Customer Details */}
            <div className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs">
              <h3 className="font-bold text-sm">2. Customer Details</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name</label>
                  <Input
                    aria-label="Your name"
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone Number</label>
                  <Input
                    aria-label="Your phone number"
                    type="tel"
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>
              {channel === "DirectDelivery" && (
                <div>
                  <label className="block text-xs font-semibold mb-1">Delivery Address</label>
                  <Input
                    aria-label="Delivery address"
                    autoComplete="street-address"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    className="text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Cart & Checkout Summary */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs h-fit">
            <h3 className="font-bold text-sm">Order Summary</h3>
            {!cartItems.length && (
              <p role="status" className="py-5 text-center text-sm text-muted-foreground">
                Your cart is empty. Choose a dish to get started.
              </p>
            )}
            <div className="space-y-2 text-xs divide-y divide-border">
              {cartItems.map((item, idx) => (
                <div key={idx} className="pt-2 first:pt-0">
                  <div className="flex justify-between font-semibold">
                    <span>
                      {item.quantity}x {item.name}
                    </span>
                    <span>{formatINR(item.unitPrice * item.quantity)}</span>
                  </div>
                  <div className="my-2 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Remove one ${item.name}`}
                      onClick={() =>
                        setCartItems((current) =>
                          current.flatMap((row, index) =>
                            index !== idx
                              ? [row]
                              : row.quantity > 1
                                ? [{ ...row, quantity: row.quantity - 1 }]
                                : [],
                          ),
                        )
                      }
                    >
                      −
                    </Button>
                    <span className="tabular-nums">{item.quantity}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Add one ${item.name}`}
                      onClick={() =>
                        setCartItems((current) =>
                          current.map((row, index) =>
                            index === idx ? { ...row, quantity: row.quantity + 1 } : row,
                          ),
                        )
                      }
                    >
                      +
                    </Button>
                  </div>
                  <label className="block text-xs">
                    Cooking note
                    <Input
                      value={item.cookingNotes ?? ""}
                      maxLength={500}
                      aria-label={`Cooking note for ${item.name}, portion ${idx + 1}`}
                      onChange={(event) =>
                        setCartItems((current) =>
                          current.map((row, index) =>
                            index === idx ? { ...row, cookingNotes: event.target.value } : row,
                          ),
                        )
                      }
                    />
                  </label>
                  {(
                    menuQuery.data?.find((dish) => dish.id === item.menuItemId)?.modifierGroups ??
                    []
                  ).map((group) => {
                    const selectedCount = group.options.filter((option) =>
                      item.modifiers?.some((m) => m.modifierOptionId === option.id),
                    ).length;
                    return (
                      <fieldset key={group.id} className="mt-3 rounded-lg border p-2">
                        <legend className="px-1 text-xs font-medium">
                          {group.name} � choose {group.minSelections}�{group.maxSelections}
                        </legend>
                        {group.options
                          .filter((option) => option.isAvailable)
                          .map((modifier) => {
                            const checked =
                              item.modifiers?.some((m) => m.modifierOptionId === modifier.id) ??
                              false;
                            return (
                              <label
                                key={modifier.id}
                                className="mt-2 flex items-center gap-2 text-sm"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!checked && selectedCount >= group.maxSelections}
                                  onChange={(event) =>
                                    setCartItems((current) =>
                                      current.map((row, index) =>
                                        index !== idx
                                          ? row
                                          : {
                                              ...row,
                                              modifiers: event.target.checked
                                                ? [
                                                    ...(row.modifiers ?? []),
                                                    {
                                                      modifierOptionId: modifier.id,
                                                      optionName: modifier.name,
                                                      priceDelta: modifier.priceDelta,
                                                    },
                                                  ]
                                                : row.modifiers?.filter(
                                                    (m) => m.modifierOptionId !== modifier.id,
                                                  ),
                                            },
                                      ),
                                    )
                                  }
                                />
                                {modifier.name}{" "}
                                {modifier.priceDelta ? `+${formatINR(modifier.priceDelta)}` : ""}
                              </label>
                            );
                          })}
                        {selectedCount < group.minSelections && (
                          <p className="mt-2 text-xs text-destructive">
                            Select at least {group.minSelections} options.
                          </p>
                        )}
                      </fieldset>
                    );
                  })}
                  {item.modifiers?.map((m, mi) => (
                    <p key={mi} className="text-[11px] text-muted-foreground">
                      + {m.optionName} {m.priceDelta > 0 ? `(${formatINR(m.priceDelta)})` : ""}
                    </p>
                  ))}
                  {item.cookingNotes && (
                    <p className="text-[10px] text-warning italic">"{item.cookingNotes}"</p>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-3 border-t space-y-1.5 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-medium text-foreground">
                  {food ? formatINR(food.net) : "…"}
                </span>
              </div>
              <div className="flex justify-between">
                <span>GST</span>
                <span className="font-medium text-foreground">
                  {food ? formatINR(food.tax) : "…"}
                </span>
              </div>
              {packagingFee > 0 && (
                <div className="flex justify-between">
                  <span>Eco Packaging</span>
                  <span className="font-medium text-foreground">{formatINR(packagingFee)}</span>
                </div>
              )}
              {deliveryFee > 0 ? (
                <div className="flex justify-between">
                  <span>Delivery Fee</span>
                  <span className="font-medium text-foreground">{formatINR(deliveryFee)}</span>
                </div>
              ) : channel === "DirectDelivery" ? (
                <div className="flex justify-between text-primary font-medium">
                  <span>Delivery</span>
                  <span>FREE</span>
                </div>
              ) : null}
              <div className="flex justify-between pt-2 border-t text-sm font-bold text-foreground">
                <span>Estimated total</span>
                <span className="text-primary">
                  {food ? formatINR(totalPayable) : pricing.isError ? "Pricing unavailable" : "…"}
                </span>
              </div>
            </div>

            {!meetsMinOrder && (
              <div className="p-2.5 rounded-xl bg-destructive/10 text-destructive text-xs font-semibold">
                Min. order is {formatINR(outlet.minOrderAmount)}. Add{" "}
                {formatINR(outlet.minOrderAmount - subtotal)} more to checkout.
              </div>
            )}

            <div className="pt-2">
              <label className="block text-xs font-semibold mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as "UpiOnline" | "PayOnDelivery")}
                className="w-full rounded-xl border border-border bg-background p-2 text-xs font-semibold"
              >
                <option value="UpiOnline">UPI Instant Payment (GPay, PhonePe, Paytm)</option>
                <option value="PayOnDelivery">Pay on Delivery / Collection</option>
              </select>
            </div>

            <Button
              onClick={handlePlaceOrder}
              disabled={
                !cartItems.length ||
                !customerName.trim() ||
                !customerPhone.trim() ||
                !food ||
                checkoutMutation.isPending ||
                !meetsMinOrder ||
                (timing === "Immediate" && !canPlaceImmediate)
              }
              className="w-full rounded-full gap-2 font-bold"
            >
              <span>
                Place Order ·{" "}
                {food ? formatINR(totalPayable) : pricing.isError ? "Pricing unavailable" : "…"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        /* Order Placed Confirmation View with Order Tracking */
        <div className="rounded-xl border border-border bg-card p-6 shadow-xs text-center space-y-4 max-w-md mx-auto">
          <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <CheckCircle2 className="h-6 w-6" />
          </div>

          <div>
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Order Confirmed
            </span>
            <h3 className="text-xl font-bold font-display mt-0.5">
              Order #{checkoutResult.orderNumber}
            </h3>
            <p className="text-xs text-muted-foreground">
              Token: <strong>{checkoutResult.token}</strong> · Status: {checkoutResult.status}
            </p>
          </div>

          {checkoutResult.upiUri && (
            <div className="p-4 rounded-2xl border border-dashed border-border bg-secondary/15 space-y-2">
              <p className="text-xs font-bold">
                Pay {formatINR(checkoutResult.totalPayable)} with UPI
              </p>
              <div className="flex justify-center py-1">
                <QRCodeSVG value={checkoutResult.upiUri} size={160} marginSize={2} />
              </div>
              <p className="text-[11px] text-muted-foreground">{checkoutResult.payeeVpa}</p>
              <a
                href={checkoutResult.upiUri}
                className="inline-block text-xs font-bold text-primary underline"
              >
                Open UPI App
              </a>
            </div>
          )}

          {checkoutResult.trackingToken && (
            <div className="p-3 rounded-2xl border border-border bg-muted/30 text-left space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span>Private Tracking Link</span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Use this private tracking link to check live kitchen progress for Order #
                {checkoutResult.orderNumber}.
              </p>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(
                    `${window.location.origin}/order/track/${checkoutResult.trackingToken}`,
                  );
                  toast.success("Tracking link copied to clipboard!");
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
              >
                <Copy className="h-3 w-3" /> Copy Secure Order Tracking Link
              </button>
            </div>
          )}

          <div className="text-xs text-muted-foreground pt-2 border-t">
            <p>
              Estimated fulfillment:{" "}
              <strong>
                {new Date(checkoutResult.estimatedFulfillmentUtc).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </strong>
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setCheckoutResult(null)}
            className="rounded-full text-xs"
          >
            Back to Menu
          </Button>
        </div>
      )}
    </div>
  );
}

import { menuQuote } from "@/lib/billing";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Check, ChefHat, CircleDot, Flame, Languages, Loader2, Minus, PackageCheck, Plus, Search, ShoppingBag, Sparkles, Utensils, X, Bell, Receipt, HandPlatter } from "lucide-react";
import { toast } from "sonner";
import { formatINR } from "@/lib/mock-data";
import type { Category, MenuItem, Order, OrderStatus } from "@/types";
import { useMenu } from "@/hooks/use-menu";
import { CookingNoteEditor, CookingNoteField } from "@/components/cooking-note";
import { useCart, type SelectedModifier } from "@/hooks/use-cart";
import { useQRResolution } from "@/hooks/use-qr";
import { useCustomerVisit } from "@/hooks/use-customer-visit";
import { CustomerPartySetup } from "@/components/customer-party-setup";
import { CustomerCancellation } from "@/components/cancellation-review";
import { RestaurantFeedback } from "@/components/restaurant-feedback";
import { CustomerVisitBill } from "@/components/customer-visit-bill";
import { useQueryClient } from "@tanstack/react-query";

type SearchParams = {
  r?: string;
  t?: number;
};

export const Route = createFileRoute("/t/$qrToken")({
  validateSearch: (search: Record<string, unknown>): SearchParams => {
    return {
      r: (search.r as string) || "saffron-sage",
      t: Number(search.t) || 4,
    };
  },
  head: () => ({
    meta: [
      { title: "Menu — Tablo demo" },
      { name: "description", content: "Mobile-first QR ordering experience for diners." },
    ],
  }),
  component: () => <div className="customer-ordering"><CustomerPage /></div>,
});

const stages: { key: OrderStatus; label: string; icon: typeof CircleDot }[] = [
  { key: "placed", label: "Order placed", icon: CircleDot },
  { key: "accepted", label: "Accepted by staff", icon: Check },
  { key: "preparing", label: "Preparing", icon: Flame },
  { key: "ready", label: "Ready to serve", icon: PackageCheck },
  { key: "served", label: "Served", icon: Check },
];

type Stage = "menu" | "confirmed";

function CustomerPage() {
  const { qrToken } = Route.useParams();
  const queryClient = useQueryClient();
  const visit = useCustomerVisit(qrToken);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  
  const [stage, setStage] = useState<Stage>("menu");
  const [selectedCat, setSelectedCat] = useState<Category | null>(null);
  const [query, setQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serviceDrawerOpen, setServiceDrawerOpen] = useState(false);

  const { data: qrData, isLoading: loadingQR, error: qrError } = useQRResolution(qrToken);
  const { data: menu = [], isLoading: loadingMenu } = useMenu(qrData?.restaurantId || null);
  const { cart, cartCount, cartTotal, addOrUpdateItem, updateLineQty, updateNote, updateQty, qtyOf, clearCart } = useCart();
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);

  const currentOrder = visit.order.data;
  const pricing = visit.review.data?.pricing;
  const quote = pricing ? menuQuote(cart.map(line => ({
    id: line.item.id,
    amount: line.qty * (line.item.price + (line.selectedModifiers?.reduce((s, m) => s + m.priceDelta, 0) ?? 0)),
  })), pricing, "dineIn") : undefined;
  const [isServicePending, setServicePending] = useState(false);
  const hasPendingWaiter = false;
  const hasPendingBill = !!visit.review.data?.orderingClosed;
  async function createServiceReq(type: string) {
    setServicePending(true);
    try {
      await visit.request(type);
      toast.success(type === "RequestBill" ? "Bill requested. Your waiter will review and close your bill, sending it to the Cashier." : "Your waiter has been notified.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not send your request."); }
    finally { setServicePending(false); }
  }
  const loading = loadingQR || (qrData && loadingMenu);

  const categories = useMemo(() => Array.from(new Set(menu.map((m) => m.category))), [menu]);
  const activeCat = selectedCat || categories[0] || "";
  const setActiveCat = setSelectedCat;

  const visible = useMemo(() => {
    return menu.filter((m) => {
      const matchesSearch = m.name.toLowerCase().includes(query.toLowerCase());
      const matchesCategory = query.trim() ? true : m.category === activeCat;
      return matchesSearch && matchesCategory;
    });
  }, [activeCat, query, menu]);

  const handlePlaceOrder = async () => {
    if (!qrData || cart.length === 0) return;
    if (visit.review.data?.orderingClosed || (!visit.review.data?.accepted && visit.session && now >= Date.parse(visit.session.expiresAtUtc))) {
      toast.error("Ordering is closed. View your bill or ask your waiter for help.");
      return;
    }

    setSubmitting(true);
    try {
      const { orderId: newOrderId } = await visit.submit(cart.map(line => ({
        menuItemId: line.item.id, quantity: line.qty,
        specialInstructions: line.specialInstructions || undefined,
        selectedModifiers: line.selectedModifiers?.map(modifier => ({
          modifierGroupId: modifier.modifierGroupId, modifierOptionId: modifier.modifierOptionId,
        })),
      })));
      setOrderId(newOrderId);
      clearCart();
      queryClient.invalidateQueries({ queryKey: ["order", newOrderId] });
      setDrawerOpen(false);
      setStage("confirmed");
      toast.success("Order sent to the kitchen!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not place order");
    } finally {
      setSubmitting(false);
    }
  };

  if (qrError) {
    return (
      <div className="grid min-h-screen place-items-center bg-secondary/40">
        <div className="text-center p-6">
          <Utensils className="mx-auto h-8 w-8 text-muted-foreground mb-4" />
          <h2 className="text-lg font-bold">Invalid QR Code</h2>
          <p className="text-sm text-muted-foreground mt-2">This table does not exist or is currently inactive.</p>
        </div>
      </div>
    );
  }

  if (loading || !qrData) {
    return (
      <div className="grid min-h-screen place-items-center bg-secondary/40">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!visit.session) return <CustomerPartySetup restaurant={qrData.restaurantName} table={qrData.tableNameOrNumber} enroll={visit.enroll} />;
  if (visit.review.isError) return <main className="mx-auto max-w-md p-6"><h1 className="font-display text-xl font-bold">Your party couldn’t load</h1><p className="my-3 text-sm text-muted-foreground">{visit.review.error.message}</p><button className="rounded-full bg-primary px-5 py-2 text-primary-foreground" onClick={() => void visit.refresh()}>Try again</button><button className="ml-3 text-sm text-primary" onClick={() => { clearCart(); visit.leave(); }}>Start or join a party</button></main>;
  const feedback = <>
    {currentOrder && (!visit.review.data?.orderingClosed || currentOrder.cancellationRequestId) &&
      <CustomerCancellation key={currentOrder.id} order={currentOrder} request={visit.requestCancellation} />}
    <RestaurantFeedback prompt={visit.review.data?.restaurantFeedback} rate={visit.rate} />
  </>;
  if (visit.review.data?.orderingClosed) return <main className="mx-auto max-w-md space-y-5 p-5">
    <h1 className="font-display text-2xl font-bold">{qrData.restaurantName}</h1>
    <p className="text-sm text-muted-foreground">
      {visit.review.data.bills.every(bill => bill.status === "Settled")
        ? "Payment settled! Thank you for dining with us."
        : "Bill requested. Your waiter is reviewing and closing your bill, sending it to the cashier for payment."}
    </p>
    <CustomerVisitBill bills={visit.review.data.bills} googleReviewUrl={visit.review.data.googleReviewUrl} />
    {feedback}
    {visit.review.data.bills.every(bill => bill.status === "Settled") && <button className="rounded-full border px-4 py-2 text-sm" onClick={() => { clearCart(); visit.leave(); setStage("menu"); }}>Start a new visit</button>}
  </main>;
  if (stage === "confirmed") {
    const displayStatus = currentOrder?.status || "placed";
    const displayCart = currentOrder ? currentOrder.items.map(i => ({ item: i, qty: i.qty, specialInstructions: i.special_instructions })) : cart;
    const displayTotal = currentOrder ? currentOrder.total : (quote?.total ?? cartTotal);
    const displayExceptionReason = currentOrder?.exception_reason || null;

    return (
      <Confirmation 
        cart={displayCart} 
        quote={quote}
        total={displayTotal}
        stage={displayStatus} 
        exceptionReason={displayExceptionReason}
        feedback={feedback}
        currentOrder={currentOrder || undefined}
        onDone={() => { 
          setStage("menu"); 
          clearCart(); 
          // Do not remove orderId so they can continue tracking it!
        }} 
      />
    );
  }

  return (
    <div className="min-h-screen bg-secondary/40 pb-32">
      <div className="mx-auto max-w-md bg-background shadow-card sm:my-6 sm:rounded-[2rem]">
        <div className="rounded-b-[2rem] bg-gradient-primary px-5 pb-6 pt-8 text-primary-foreground sm:rounded-[2rem]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider opacity-80">{qrData.restaurantTagline}</p>
              <h1 className="font-display text-2xl font-bold">{qrData.restaurantName}</h1>
            </div>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">{qrData.tableNameOrNumber}{currentOrder?.group_label}</span>
          </div>
          <div className="mt-3 flex items-center gap-3 text-xs opacity-90">
            <span className="inline-flex items-center gap-1"><Languages className="h-3.5 w-3.5" /> EN · മലയാളം</span>
            <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> Daily specials live</span>
            <button type="button" onClick={() => setServiceDrawerOpen(true)} className="ml-auto rounded-full border border-white/40 px-3 py-2 font-semibold">Help & bill</button>
          </div>
          <div className="relative mt-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/60" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              type="search"
              aria-label="Search the menu"
              placeholder="Search the menu…"
              className="w-full rounded-full border-0 bg-white py-3 pl-10 pr-4 text-sm text-foreground placeholder:text-foreground/50 focus:outline-none focus:ring-2 focus:ring-white/40"
            />
          </div>
        </div>

        <div className="mx-5 mt-4 rounded-xl border bg-card p-3 text-sm">
          {visit.review.data?.accepted ? "Your party is accepted. Keep adding items until you request the bill." :
            now < Date.parse(visit.session.expiresAtUtc) ? `Place your first order within ${Math.max(0, Math.ceil((Date.parse(visit.session.expiresAtUtc) - now) / 1000))} seconds. Your order remains visible while staff review it.` :
              "Your ordering window has ended. You can track your submitted order. Ask your waiter for a new party code to order again."}
          {visit.session.partyCode && <p className="mt-2 text-xs text-muted-foreground">Private party code · <strong>{visit.session.partyCode}</strong> · Share only with your party.</p>}
        </div>
        <div className="mx-5">{feedback}</div>
        {!!visit.review.data?.bills.length && <details className="mx-5 mt-4 rounded-xl border bg-card p-3"><summary className="cursor-pointer text-sm font-semibold">View your bill</summary><div className="mt-3"><CustomerVisitBill bills={visit.review.data.bills} googleReviewUrl={visit.review.data.googleReviewUrl} /></div></details>}
        {!qrData.isAcceptingOrders && (
          <div className="mx-5 mt-4 rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <div className="flex items-center gap-2 font-semibold">
              <Sparkles className="h-4 w-4" /> Not accepting orders
            </div>
            <p className="mt-1 opacity-90">The restaurant is temporarily not accepting orders. You can browse the menu for now.</p>
          </div>
        )}

        <div className="sticky top-0 z-10 -mt-3 flex gap-2 overflow-x-auto bg-background/80 px-5 py-3 backdrop-blur">
          {categories.map((c) => (
            <button
              key={c}
              aria-pressed={activeCat === c}
              onClick={() => setActiveCat(c)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${activeCat === c ? "bg-foreground text-background" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="space-y-4 px-5 pb-6 pt-2">
          {visible.length === 0 ? (
            <EmptyState />
          ) : (
            visible.map((m) => (
              <article key={m.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
                <div className="flex gap-3 p-3">
                  <div className="relative h-20 w-20 shrink-0 sm:h-24 sm:w-24 overflow-hidden rounded-2xl">
                    <img src={m.image} alt={m.name} loading="lazy" width={768} height={768} className={`h-full w-full object-cover transition-transform ${!m.available ? "grayscale" : "hover:scale-105"}`} />
                    {m.special && (
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-warning/90 px-1.5 py-0.5 text-[10px] font-bold text-foreground">Today's Special</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-base font-semibold leading-tight">{m.name}</h3>
                      {m.popular && <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">Popular</span>}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{m.description}</p>
                    {m.available && !m.modifierGroups?.length && <button type="button" onClick={()=>setCustomizingItem(m)}
                      aria-label={`Add ${m.name} with a cooking note`} className="mt-1 py-1 text-xs font-semibold text-primary">Add with note</button>}
                    {m.modifierGroups && m.modifierGroups.length > 0 && (
                      <p className="mt-1 text-[10px] font-medium text-primary">Customizable options</p>
                    )}
                    <div className="mt-2 flex items-center justify-between">
                      <p className="font-display text-sm font-bold">{formatINR(m.price)}</p>
                      {!m.available ? (
                        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">Sold out</span>
                      ) : m.modifierGroups && m.modifierGroups.length > 0 ? (
                        qtyOf(m.id) === 0 ? (
                          <button onClick={() => setCustomizingItem(m)} className="inline-flex items-center gap-1 rounded-full bg-foreground px-3 py-1.5 text-xs font-semibold text-background transition-transform active:scale-95">
                            <Plus className="h-3 w-3" /> Customize
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button aria-label={`Remove one ${m.name}`} onClick={() => updateQty(m, -1)} className="grid h-11 w-11 place-items-center rounded-full bg-secondary text-foreground hover:bg-secondary/80">
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[1ch] text-center text-xs font-bold text-primary">{qtyOf(m.id)}</span>
                            <button onClick={() => setCustomizingItem(m)} className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary transition-transform active:scale-95">
                              <Plus className="h-3 w-3" /> Add another
                            </button>
                          </div>
                        )
                      ) : qtyOf(m.id) === 0 ? (
                        <button aria-label={`Add one ${m.name}`} onClick={() => updateQty(m, +1)} className="inline-flex items-center gap-1 rounded-full bg-foreground px-3 py-1.5 text-xs font-semibold text-background transition-transform active:scale-95">
                          <Plus className="h-3 w-3" /> Add
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 rounded-full bg-primary-soft p-0.5">
                          <button aria-label={`Remove one ${m.name}`} onClick={() => updateQty(m, -1)} className="grid h-11 w-11 place-items-center rounded-full bg-card text-primary"><Minus className="h-3 w-3" /></button>
                          <span className="min-w-[1ch] text-center text-xs font-bold text-primary">{qtyOf(m.id)}</span>
                          <button aria-label={`Add one ${m.name}`} onClick={() => updateQty(m, +1)} className="grid h-11 w-11 place-items-center rounded-full bg-gradient-primary text-primary-foreground"><Plus className="h-3 w-3" /></button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      </div>

      {stage === "menu" && orderId && currentOrder?.status && currentOrder.status !== "served" && currentOrder.status !== "cancelled" && currentOrder.status !== "rejected" && (
        <button
          onClick={() => setStage("confirmed")}
          className="fixed inset-x-3 bottom-20 z-20 mx-auto flex w-[calc(100%-1.5rem)] max-w-md items-center justify-between rounded-full bg-foreground px-5 py-3.5 text-background shadow-glow sm:bottom-24"
        >
          <span className="inline-flex items-center gap-2 font-semibold text-sm">
            <PackageCheck className="h-4 w-4 text-primary" />
            Active order in progress
          </span>
          <span className="text-sm font-bold text-primary">Track Order</span>
        </button>
      )}

      {cartCount > 0 && (
        <button
          onClick={() => setDrawerOpen(true)}
          className="fixed inset-x-3 bottom-3 z-30 mx-auto flex w-[calc(100%-1.5rem)] max-w-md items-center justify-between rounded-full bg-gradient-primary px-5 py-4 text-primary-foreground shadow-glow sm:bottom-6"
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-white/20"><ShoppingBag className="h-4 w-4" /></span>
            {cartCount} item{cartCount > 1 ? "s" : ""}
          </span>
          <span className="font-display text-base font-bold">{formatINR(cartTotal)} · View cart</span>
        </button>
      )}

      {serviceDrawerOpen && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-foreground/40 backdrop-blur-sm" onClick={() => setServiceDrawerOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[90dvh] max-w-md overflow-y-auto animate-float-up rounded-t-[2rem] bg-card p-5 shadow-glow sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:rounded-[2rem]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold">Service</h2>
              <button onClick={() => setServiceDrawerOpen(false)} className="grid h-8 w-8 place-items-center rounded-full bg-secondary"><X className="h-4 w-4" /></button>
            </div>
            
            <div className="space-y-3">
              <RestaurantFeedback prompt={visit.review.data?.restaurantFeedback} rate={visit.rate} />
              <button
                onClick={() => {
                  createServiceReq("CallWaiter");
                  setServiceDrawerOpen(false);
                }}
                disabled={hasPendingWaiter || isServicePending}
                className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-secondary disabled:opacity-60"
              >
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                  <HandPlatter className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <p className="font-semibold">{hasPendingWaiter ? "Waiter notified" : "Call Waiter"}</p>
                  <p className="text-xs text-muted-foreground">{hasPendingWaiter ? "A waiter is on the way." : "Request staff assistance at your table."}</p>
                </div>
              </button>

              <button
                onClick={() => {
                  createServiceReq("RequestBill");
                  setServiceDrawerOpen(false);
                }}
                disabled={hasPendingBill || isServicePending}
                className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-secondary disabled:opacity-60"
              >
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary text-foreground">
                  <Receipt className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <p className="font-semibold">{hasPendingBill ? "Bill requested" : "Request Bill"}</p>
                  <p className="text-xs text-muted-foreground">{hasPendingBill ? "Your waiter is reviewing your bill." : "Ready to leave? Get the check."}</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {drawerOpen && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-foreground/40 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-md animate-float-up rounded-t-[2rem] bg-card p-5 shadow-glow sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:rounded-[2rem]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" />
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Your order · {qrData.tableNameOrNumber}</h2>
              <button onClick={() => setDrawerOpen(false)} className="grid h-8 w-8 place-items-center rounded-full bg-secondary"><X className="h-4 w-4" /></button>
            </div>
            <ul className="mt-4 max-h-[40vh] divide-y divide-border overflow-y-auto">
              {cart.map((l) => {
                const modDelta = l.selectedModifiers?.reduce((s, m) => s + m.priceDelta, 0) || 0;
                const unitPrice = l.item.price + modDelta;

                return (
                  <li key={l.lineId} className="flex items-center gap-3 py-3">
                    <img src={l.item.image} alt="" className="h-12 w-12 rounded-xl object-cover shrink-0" loading="lazy" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{l.item.name}</p>
                      <p className="text-xs text-muted-foreground">{formatINR(unitPrice)} each</p>
                      {l.selectedModifiers && l.selectedModifiers.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {l.selectedModifiers.map((m, idx) => (
                            <span key={idx} className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                              {m.optionName}{m.priceDelta > 0 ? ` (+${formatINR(m.priceDelta)})` : ""}
                            </span>
                          ))}
                        </div>
                      )}
                      <CookingNoteEditor name={l.item.name} note={l.specialInstructions} quantity={l.qty} disabled={submitting}
                        save={(note,one)=>updateNote(l.lineId,note,one)} />
                      {l.specialInstructions && (
                        <p className="mt-0.5 text-[11px] break-words italic text-muted-foreground">Note: “{l.specialInstructions}”</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 rounded-full bg-secondary p-0.5 shrink-0">
                      <button onClick={() => updateLineQty(l.lineId, -1)} className="grid h-11 w-11 place-items-center rounded-full bg-card"><Minus className="h-3 w-3" /></button>
                      <span className="min-w-[1ch] text-center text-xs font-bold">{l.qty}</span>
                      <button onClick={() => updateLineQty(l.lineId, +1)} className="grid h-11 w-11 place-items-center rounded-full bg-gradient-primary text-primary-foreground"><Plus className="h-3 w-3" /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
              <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>{quote ? formatINR(quote.net) : "…"}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>GST</span><span>{quote ? formatINR(quote.tax) : "…"}</span></div>
              <div className="flex justify-between pt-1 font-display text-base font-bold"><span>Total</span><span>{quote ? formatINR(quote.total) : "Pricing unavailable"}</span></div>
            </div>
            <button
              onClick={handlePlaceOrder}
              disabled={!quote || submitting || cart.some(c => !c.item.available) || !qrData.isAcceptingOrders}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {!qrData.isAcceptingOrders ? "Not accepting orders" : cart.some(c => !c.item.available) ? "Some items sold out" : "Place order"}
            </button>
          </div>
        </div>
      )}

      {customizingItem && (
        <CustomizationModal
          item={customizingItem}
          onClose={() => setCustomizingItem(null)}
          onAdd={(item, qty, modifiers, instructions) => {
            addOrUpdateItem(item, qty, modifiers, instructions);
            toast.success(`Added ${qty}x ${item.name} to order`);
          }}
        />
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center">
      <Utensils className="mx-auto h-8 w-8 text-muted-foreground" />
      <p className="mt-3 text-sm font-medium">No dishes match that search.</p>
      <p className="text-xs text-muted-foreground">Try a different category or keyword.</p>
    </div>
  );
}

function Confirmation({ feedback, quote, cart, total, stage, exceptionReason, currentOrder, onDone }: { feedback: React.ReactNode; quote?: ReturnType<typeof menuQuote>; cart: { item: any, qty: number }[]; total: number; stage: OrderStatus; exceptionReason?: string | null; currentOrder?: Order; onDone: () => void }) {
  const displayStage = stage;
  const idx = stages.findIndex((s) => s.key === displayStage);
  const isException = stage === "cancelled" || stage === "rejected";

  let title = "Order placed!";
  let subtitle = "Waiting for staff to accept your order. Sit back, we'll notify you.";
  let MainIcon = ChefHat;

  if (isException) {
    title = stage === "rejected" ? "Order Not Accepted" : "Order Cancelled";
    subtitle = "We couldn't fulfill this order. Please see details below.";
    MainIcon = X;
  } else if (displayStage === "accepted") {
    title = "Order accepted!";
    subtitle = "Staff accepted your order. Getting ready for the kitchen!";
    MainIcon = Check;
  } else if (displayStage === "preparing") {
    title = "Preparing your food!";
    subtitle = "The chefs are working their magic on your meal.";
    MainIcon = Flame;
  } else if (displayStage === "ready") {
    title = "Ready to serve!";
    subtitle = "Your food is ready and on its way to your table.";
    MainIcon = PackageCheck;
  } else if (displayStage === "served") {
    title = "Order Served!";
    subtitle = "Enjoy your meal!";
    MainIcon = Check;
  }

  return (
    <div className="min-h-screen bg-secondary/40 pb-12">
      <div className="mx-auto max-w-md bg-background sm:my-6 sm:rounded-[2rem] sm:shadow-card">
        <div className={`rounded-b-[2rem] p-7 text-center text-primary-foreground sm:rounded-[2rem] ${isException ? "bg-destructive" : displayStage === "served" ? "bg-success" : "bg-gradient-primary"}`}>
          <div className={`mx-auto grid place-items-center rounded-full bg-white/20 backdrop-blur transition-all duration-700 ease-out ${displayStage === "served" ? "h-20 w-20 ring-4 ring-white/30 shadow-[0_0_40px_rgba(255,255,255,0.4)] scale-110" : "h-16 w-16"}`}>
            <MainIcon className={displayStage === "served" ? "h-10 w-10 text-white drop-shadow-md" : "h-7 w-7"} strokeWidth={displayStage === "served" ? 3 : 2} />
          </div>
          <h1 className="mt-6 font-display text-2xl font-bold">
            {title}
          </h1>
          <p className="mt-1 text-sm opacity-90">
            {subtitle}
          </p>
        </div>
        <div className="px-5 py-6">
          {!isException && (
            <ol className="relative space-y-4 before:absolute before:bottom-[22px] before:left-[22px] before:top-[22px] before:w-px before:bg-border" aria-label="Order progress">
              {stages.map((s, i) => {
                const reached = i <= idx || (idx === -1 && i === 0);
                const Icon = s.icon;
                return (
                  <li key={s.key} className="relative grid min-h-11 grid-cols-[44px_minmax(0,1fr)] items-center gap-3" aria-current={i === idx ? "step" : undefined}>
                    <span className={`relative grid h-11 w-11 place-items-center rounded-full border-2 ${reached ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground"}`}>
                      {i === idx && s.key !== "served" ? <span className="h-2 w-2 animate-pulse-dot rounded-full bg-current" /> : <Icon className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0 py-1">
                      <p className={`break-words text-sm font-semibold ${reached ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</p>
                      {i === idx && displayStage !== "served" && <p className="text-xs text-primary">In progress…</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {isException && exceptionReason && (
            <div className="mb-6 rounded-2xl bg-destructive/10 p-4 text-sm text-destructive">
              <span className="font-semibold block mb-1">Reason for cancellation:</span>
              {exceptionReason}
            </div>
          )}

          <div className="mt-6 rounded-2xl border border-border bg-card p-4">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Order summary · Table {currentOrder?.table_number}{currentOrder?.group_label}</p>
            <ul className="mt-2 divide-y divide-border text-sm">
              {cart.map((l: any, idx: number) => {
                const modDelta = l.selectedModifiers?.reduce((s: number, m: any) => s + (m.priceDelta || 0), 0) || 0;
                const unitPrice = (l.item?.price || 0) + modDelta;
                const lineTotal = l.qty * unitPrice;

                return (
                  <li key={l.lineId || idx} className="py-2">
                    <div className="flex justify-between">
                      <span className="font-medium">{l.qty} × {l.item?.name}</span>
                      <span className={`font-semibold ${isException ? "line-through text-muted-foreground" : ""}`}>{formatINR(lineTotal)}</span>
                    </div>
                    {l.selectedModifiers && l.selectedModifiers.length > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        {l.selectedModifiers.map((m: any) => m.optionName).join(", ")}
                      </p>
                    )}
                    {l.specialInstructions && (
                      <p className="text-[11px] break-words italic text-muted-foreground">“{l.specialInstructions}”</p>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span className={isException ? "line-through" : ""}>{formatINR(currentOrder?.subtotal ?? quote?.net ?? total)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>GST</span>
                <span className={isException ? "line-through" : ""}>{formatINR(currentOrder?.tax ?? quote?.tax ?? 0)}</span>
              </div>
              <div className="flex justify-between pt-1 font-display text-base font-bold">
                <span>Total</span>
                <span className={isException ? "line-through text-muted-foreground" : ""}>{formatINR(currentOrder?.total ?? total)}</span>
              </div>
            </div>
          </div>
          {feedback}
          <button onClick={onDone} className="mt-5 w-full rounded-full border border-border bg-card py-3 text-sm font-semibold hover:bg-secondary">
            Order something else
          </button>
        </div>
      </div>
    </div>
  );
}

function CustomizationModal({
  item,
  onClose,
  onAdd,
}: {
  item: MenuItem;
  onClose: () => void;
  onAdd: (
    item: MenuItem,
    qty: number,
    modifiers: SelectedModifier[],
    instructions: string
  ) => void;
}) {
  const [qty, setQty] = useState(1);
  const [instructions, setInstructions] = useState("");
  const [selectedOptionIds, setSelectedOptionIds] = useState<Record<string, string[]>>({});

  useEffect(() => {
    const initial: Record<string, string[]> = {};
    for (const group of item.modifierGroups || []) {
      if (group.minSelections > 0 && group.options?.length > 0 && group.maxSelections === 1) {
        initial[group.id] = [group.options[0].id];
      }
    }
    setSelectedOptionIds(initial);
  }, [item]);

  const toggleOption = (groupId: string, optionId: string, maxSelections: number) => {
    setSelectedOptionIds((prev) => {
      const current = prev[groupId] || [];
      if (maxSelections === 1) {
        return { ...prev, [groupId]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
      }
      if (current.length < maxSelections) {
        return { ...prev, [groupId]: [...current, optionId] };
      }
      return prev;
    });
  };

  const isValid = useMemo(() => {
    for (const group of item.modifierGroups || []) {
      const count = (selectedOptionIds[group.id] || []).length;
      if (count < (group.minSelections || 0)) return false;
      if (count > (group.maxSelections || 1)) return false;
    }
    return true;
  }, [item, selectedOptionIds]);

  const selectedModifiersList = useMemo(() => {
    const list: SelectedModifier[] = [];
    for (const group of item.modifierGroups || []) {
      const chosenIds = selectedOptionIds[group.id] || [];
      for (const optId of chosenIds) {
        const opt = group.options?.find((o: any) => o.id === optId);
        if (opt) {
          list.push({
            modifierGroupId: group.id,
            modifierOptionId: opt.id,
            optionName: opt.name,
            priceDelta: Number(opt.priceDelta || 0),
          });
        }
      }
    }
    return list;
  }, [item, selectedOptionIds]);

  const unitModifierDelta = selectedModifiersList.reduce((s, m) => s + m.priceDelta, 0);
  const lineUnitPrice = item.price + unitModifierDelta;
  const lineTotal = lineUnitPrice * qty;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-foreground/50 backdrop-blur-sm" onClick={() => onClose()} />
      <div className="relative z-10 w-full max-w-lg max-h-[85vh] overflow-hidden rounded-t-[2rem] bg-card p-6 shadow-glow flex flex-col sm:rounded-[2rem]">
        <div className="flex items-start justify-between pb-3 border-b border-border">
          <div>
            <h2 className="font-display text-lg font-bold">{item.name}</h2>
            <p className="text-xs text-muted-foreground">{item.description}</p>
            <p className="mt-1 font-display text-sm font-semibold text-primary">{formatINR(item.price)} base</p>
          </div>
          <button onClick={() => onClose()} className="grid h-8 w-8 place-items-center rounded-full bg-secondary">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-5">
          {item.modifierGroups?.map((group: any) => {
            const isSingle = group.maxSelections === 1;
            const chosen = selectedOptionIds[group.id] || [];
            const isMet = chosen.length >= group.minSelections;

            return (
              <div key={group.id} className="rounded-2xl border border-border bg-secondary/30 p-4">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-sm">{group.name}</h3>
                    <p className="text-[11px] text-muted-foreground">
                      {group.minSelections > 0
                        ? `Required · Choose ${group.minSelections === group.maxSelections ? group.minSelections : `${group.minSelections} to ${group.maxSelections}`}`
                        : `Optional · Up to ${group.maxSelections}`}
                    </p>
                  </div>
                  {group.minSelections > 0 && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isMet ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                      {isMet ? "Done" : "Required"}
                    </span>
                  )}
                </div>

                <div className="space-y-2 mt-3">
                  {group.options?.map((opt: any) => {
                    const isSelected = chosen.includes(opt.id);
                    const delta = Number(opt.priceDelta || 0);

                    return (
                      <label
                        key={opt.id}
                        onClick={() => toggleOption(group.id, opt.id, group.maxSelections)}
                        className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                          isSelected ? "border-primary bg-primary-soft/50 font-semibold" : "border-border bg-card hover:bg-secondary/60"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type={isSingle ? "radio" : "checkbox"}
                            name={group.id}
                            checked={isSelected}
                            onChange={() => {}}
                            className="text-primary rounded"
                          />
                          <span>{opt.name}</span>
                        </div>
                        <span className="text-muted-foreground">
                          {delta > 0 ? `+${formatINR(delta)}` : delta < 0 ? `-${formatINR(Math.abs(delta))}` : "Free"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="rounded-2xl border border-border p-4 bg-secondary/20">
            <CookingNoteField value={instructions} change={setInstructions} />
          </div>
        </div>

        <div className="pt-3 border-t border-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 rounded-full bg-secondary p-1">
            <button
              onClick={() => setQty(Math.max(1, qty - 1))}
              disabled={qty <= 1}
              className="grid h-8 w-8 place-items-center rounded-full bg-card disabled:opacity-40"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="min-w-[2ch] text-center text-sm font-bold">{qty}</span>
            <button
              onClick={() => setQty(qty + 1)}
              className="grid h-8 w-8 place-items-center rounded-full bg-card"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <button
            disabled={!isValid}
            onClick={() => {
              onAdd(item, qty, selectedModifiersList, instructions);
              onClose();
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-primary py-3 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
          >
            <span>Add to Order · {formatINR(lineTotal)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

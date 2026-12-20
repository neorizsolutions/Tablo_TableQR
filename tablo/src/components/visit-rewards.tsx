import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, Check, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { crmApi } from "@/services/crm";
import { visitRewardsApi, type RewardBillReview } from "@/services/visit-rewards";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Please try again.";
const money = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 4 })}`;
const selectClass = "w-full rounded-md border border-input bg-background p-2 text-sm";

export function VisitRewards({ restaurantId }: { restaurantId: string }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["visitRewards", restaurantId],
    queryFn: () => visitRewardsApi.get(restaurantId),
    retry: false,
  });
  const bills = useQuery({
    queryKey: ["visitRewardBills", restaurantId],
    queryFn: () => visitRewardsApi.bills(restaurantId),
    retry: false,
  });
  const [customerId, setCustomerId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [paidBillId, setPaidBillId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [openBillId, setOpenBillId] = useState("");
  const [review, setReview] = useState<RewardBillReview | null>(null);
  const [rewardId, setRewardId] = useState("");
  const [lineId, setLineId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      await client.invalidateQueries();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const data = query.data;
  const selected = data?.customers.find((c) => c.id === customerId);
  const available =
    data?.rewards.filter((r) => r.customerId === customerId && !r.redemptionBillId) ?? [];
  const history = data?.rewards.filter((r) => r.customerId === customerId) ?? [];
  function changeCustomer(id: string) {
    setCustomerId(id);
    setRewardId("");
    setLineId("");
    setReview(null);
    setConfirmed(false);
  }
  async function register(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      const customer = await crmApi.createCustomer(restaurantId, {
        name,
        phone,
        consentGiven: consent,
      });
      changeCustomer(customer.id);
      setName("");
      setPhone("");
      setConsent(false);
      setNotice("Customer registered. Registration alone does not earn a visit stamp.");
    });
  }
  return (
    <section aria-label="Visit and rewards" className="mb-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Gift size={21} /> Visit & Rewards
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Five verified visits earn one free item on a later visit. One stamp per customer per
            business day.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={busy || query.isFetching}
          onClick={() => {
            void query.refetch();
            void bills.refetch();
          }}
        >
          <RefreshCw className="mr-2 size-4" />
          Refresh rewards
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-destructive p-3 text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-md border border-primary/40 p-3">
          {notice}
        </p>
      )}
      {query.isPending ? (
        <p role="status">Loading visit rewards…</p>
      ) : query.isError || !data ? (
        <div role="alert" className="rounded-xl border p-5">
          <p>Visit rewards could not load. {errorMessage(query.error)}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry rewards
          </Button>
        </div>
      ) : (
        <>
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h3 className="font-semibold">
              Reward program · {data.program.enabled ? "Enabled" : "Disabled"}
            </h3>
            <label className="block text-sm">
              Free item after five visits
              <select
                aria-label="Free reward item"
                className={selectClass}
                value={menuId ?? data.program.menuItemId ?? ""}
                onChange={(e) => setMenuId(e.target.value)}
              >
                <option value="">Choose a menu item</option>
                {data.menu.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-xs text-muted-foreground">
              Choose an item with a complete recipe and ingredient costs. Existing earned rewards
              keep their original item. Disabling stops new stamps; earned rewards remain valid.
            </p>
            <div className="flex gap-2">
              <Button
                disabled={busy || !(menuId ?? data.program.menuItemId)}
                onClick={() =>
                  void run(async () => {
                    await visitRewardsApi.configure(
                      restaurantId,
                      true,
                      menuId ?? data.program.menuItemId ?? "",
                    );
                    setNotice("Reward program saved.");
                  })
                }
              >
                Save & enable
              </Button>
              <Button
                variant="outline"
                disabled={busy || !data.program.enabled}
                onClick={() =>
                  void run(async () => {
                    await visitRewardsApi.configure(restaurantId, false, "");
                    setNotice("New stamps disabled. Earned rewards are preserved.");
                  })
                }
              >
                Disable new stamps
              </Button>
            </div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <form onSubmit={register} className="rounded-xl border bg-card p-5 space-y-3">
              <h3 className="font-semibold">Register a customer</h3>
              <label className="block text-sm">
                Customer name
                <Input
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                Mobile number
                <Input
                  required
                  type="tel"
                  maxLength={20}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  required
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                Customer agrees to join visit rewards and store these details. Marketing consent is
                separate.
              </label>
              <Button disabled={busy || !consent}>Register customer</Button>
            </form>
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <h3 className="font-semibold">Customer progress</h3>
              <label className="block text-sm">
                Customer
                <select
                  aria-label="Reward customer"
                  className={selectClass}
                  value={customerId}
                  onChange={(e) => changeCustomer(e.target.value)}
                >
                  <option value="">Choose a customer</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.phone}
                    </option>
                  ))}
                </select>
              </label>
              {selected && (
                <>
                  <p>
                    {selected.visits} verified visits · {available.length} available rewards
                  </p>
                  <div className="flex gap-2" aria-label={`${selected.stamps} of 5 stamps`}>
                    {[0, 1, 2, 3, 4].map((n) => (
                      <span
                        key={n}
                        className={`grid size-10 place-items-center rounded-full border ${n < selected.stamps ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
                      >
                        {n < selected.stamps ? <Check size={18} /> : n + 1}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {5 - selected.stamps} more verified visits to your next reward.
                  </p>
                  {!selected.consentGiven && (
                    <p role="alert">
                      Customer consent is required before earning or redeeming rewards.
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
          {bills.isError && (
            <p role="alert">
              Bills could not load.{" "}
              <Button variant="outline" onClick={() => void bills.refetch()}>
                Retry bills
              </Button>
            </p>
          )}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <h3 className="font-semibold">Verify a paid visit</h3>
              <p className="text-sm text-muted-foreground">
                Use a paid, unsplit dine-in bill from the last 24 hours. Each accompanying guest
                must be registered and individually confirmed present. Free-only bills do not
                qualify.
              </p>
              <label className="block text-sm">
                Paid bill
                <select
                  aria-label="Paid visit bill"
                  className={selectClass}
                  value={paidBillId}
                  onChange={(e) => {
                    setPaidBillId(e.target.value);
                    setConfirmed(false);
                  }}
                >
                  <option value="">Choose a paid bill</option>
                  {(bills.data ?? [])
                    .filter((b) => b.settledAtUtc)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.billNumber ?? b.id} · Table {b.tableNumberSnapshot} ·{" "}
                        {money(b.totalAmount)}
                      </option>
                    ))}
                </select>
              </label>
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I verified that this customer was present for this paid visit.
              </label>
              <Button
                disabled={
                  busy ||
                  !data.program.enabled ||
                  !selected?.consentGiven ||
                  !paidBillId ||
                  !confirmed
                }
                onClick={() =>
                  void run(async () => {
                    const result = await visitRewardsApi.verify(
                      restaurantId,
                      customerId,
                      paidBillId,
                      confirmed,
                    );
                    setNotice(
                      result.alreadyVerified
                        ? (result.message ?? "Visit already counted.")
                        : result.rewardUnlocked
                          ? "Fifth stamp earned! A free item is unlocked for a later visit."
                          : "Visit verified. One stamp added.",
                    );
                    setConfirmed(false);
                  })
                }
              >
                Verify & add stamp
              </Button>
            </div>
            <div className="rounded-xl border bg-card p-5 space-y-3">
              <h3 className="font-semibold">Apply one free item</h3>
              <p className="text-sm text-muted-foreground">
                Order and serve the reward item normally on a later visit. Use a quantity-one line
                without modifiers. Apply the reward before taking payment. Reward bills cannot be
                split.
              </p>
              <label className="block text-sm">
                Available reward
                <select
                  aria-label="Available visit reward"
                  className={selectClass}
                  value={rewardId}
                  onChange={(e) => {
                    setRewardId(e.target.value);
                    setLineId("");
                  }}
                >
                  <option value="">Choose a reward</option>
                  {available.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.itemName} · {new Date(r.createdAtUtc).toLocaleDateString()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                Unpaid bill
                <select
                  aria-label="Reward redemption bill"
                  className={selectClass}
                  value={openBillId}
                  onChange={(e) => {
                    setOpenBillId(e.target.value);
                    setReview(null);
                    setLineId("");
                  }}
                >
                  <option value="">Choose an unpaid bill</option>
                  {(bills.data ?? [])
                    .filter((b) => !b.settledAtUtc)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.billNumber ?? b.id} · Table {b.tableNumberSnapshot}
                      </option>
                    ))}
                </select>
              </label>
              <Button
                variant="outline"
                disabled={busy || !openBillId}
                onClick={() =>
                  void run(async () => {
                    setReview(await visitRewardsApi.bill(restaurantId, openBillId));
                    setLineId("");
                  })
                }
              >
                Review bill for reward
              </Button>
              {review && (
                <>
                  <p>Current payable: {money(review.totalAmount)}</p>
                  <label className="block text-sm">
                    Served item to make free
                    <select
                      aria-label="Reward item on bill"
                      className={selectClass}
                      value={lineId}
                      onChange={(e) => setLineId(e.target.value)}
                    >
                      <option value="">Choose the matching reward item</option>
                      {review.orders
                        .filter((o) => o.status === "Served")
                        .flatMap((o) => o.items)
                        .filter(
                          (i) =>
                            i.menuItemId === available.find((r) => r.id === rewardId)?.menuItemId &&
                            i.quantity === 1 &&
                            i.unitPrice > 0 &&
                            !i.isCancelled &&
                            !i.cancelledQuantity &&
                            !i.isRefill,
                        )
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} · {money(i.unitPrice)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <Button
                    disabled={
                      busy || !review.canSettle || !rewardId || !lineId || !selected?.consentGiven
                    }
                    onClick={() =>
                      void run(async () => {
                        await visitRewardsApi.redeem(
                          restaurantId,
                          rewardId,
                          review.id,
                          lineId,
                          crypto.randomUUID(),
                          review.revision,
                        );
                        setReview(null);
                        setRewardId("");
                        setNotice(
                          "Reward applied. Review the updated bill in billing, then settle normally. Recipe stock and promotional cost are recorded at settlement.",
                        );
                      })
                    }
                  >
                    Apply free item once
                  </Button>
                </>
              )}
            </div>
          </div>
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h3 className="font-semibold">Reward cost & history</h3>
            <p>
              Recorded promotional ingredient cost:{" "}
              <strong>{money(data.totalRecordedRewardCost)}</strong>
            </p>
            <p className="text-xs text-muted-foreground">
              Included once in normal food cost, not an additional expense or waste entry. Pending
              settlement costs are not recorded yet.
              {data.incompleteCosts > 0 && ` ${data.incompleteCosts} cost records need attention.`}
            </p>
            {history.length === 0 ? (
              <p className="text-sm">Choose a customer to see their earned rewards.</p>
            ) : (
              <ul className="space-y-2">
                {history.map((r) => (
                  <li key={r.id} className="rounded-md border p-3 text-sm">
                    <strong>{r.itemName}</strong> · {r.state}
                    <br />
                    {r.rewardCost == null
                      ? "Cost pending settlement"
                      : `Ingredient cost: ${money(r.rewardCost)}${r.costComplete ? "" : " · incomplete cost"}`}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

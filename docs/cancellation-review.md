# Dine-in cancellation review

Apply `20261214060000_AddCancellationReview` after the waiter rating migration. The migration only adds nullable fields to RestaurantSettings and Orders. There is no backfill. Enable **Manager review for cancellations** in Restaurant Settings or in the final onboarding step. It starts off. Each newly created dine-in order retains its own setting, even if the restaurant later changes the preference. Additions to an existing order follow that order’s original rules.

## Decisions

- Customers can request cancellation of their latest placed or accepted order through their QR party session while ordering is open. The request covers the entire order. Once preparation starts, moving the order back to Accepted does not restore this option. The party can request once per order.
- Staff can reject a placed order with a reason. Cancelling an accepted, preparing or ready order as a non-manager submits a request. A signed-in Admin or Owner can cancel directly with a reason.
- The dashboard shows pending orders and the original reason. Admins and owners with floor access can approve or decline. A decline needs a reason. Requests have no automatic timeout. Keep a manager available while this setting is enabled.
- A pending request keeps the original food status, charges and stock reservations. Additions to that order, item cancellation, refills, firing held food, waiter handoffs and food status changes pause until the manager decides. Kitchen and floor dashboards receive in-app updates. Staff should also pause physical preparation. A printed ticket cannot be recalled.
- Approval runs the existing cancellation path. It releases active reservations, excludes the order from chargeable totals and attempts a kitchen cancellation notice. It does not issue a payment refund. Paid, partially paid and split bills retain their guards. A decline resumes work without changing charges.
- Whole-order cancellation releases reservations without recording ingredient waste. For food already cooked, use the existing item cancellation flow with the Kitchen Waste outcome and manager approval. If a whole-order request is pending, decline it before item adjustments. Removing the last held portion after acceptance requires manager approval too.

## Reports

Open Reports → Cancellation history as Admin or Owner. The selected month uses Indian Standard Time. The history combines order status audit events and individual item cancellation logs. Whole-order totals count cancellation transitions. Individual item cancellations count portions separately, including the last portion of an order. Recorded waste comes from the item logs. Older actions without audit entries are not reconstructed.

## Verification

Run the isolated PostgreSQL checks described in [billing profiles](billing-profiles.md). The cancellation fixture runs the actual migration SQL and simulates pending and approved charges and reservation release. Run `node --test tests/cancellation-review.test.mjs tests/waiter-orders.test.mjs tests/restaurant-onboarding.test.mjs` from tablo. The .NET tests are in CancellationReviewTests.

Before rollout, use a separate API database with a customer QR session, waiter, kitchen and manager. Verify the queue, concurrent decisions, declined requests, active stock and bill totals, ticket delivery, report entries and a pre-existing order. Confirm no approval controls are shown for a different restaurant.

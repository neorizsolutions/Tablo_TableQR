# Local acceptance tests — 18 December 2026

**Result: 78 frontend + 73 backend tests passed; zero failures or skips in the final runs.** TypeScript, targeted ESLint/formatting, frontend production build and API/test Release publish passed. This is scoped local acceptance of today's annual pricing, Premium trial/onboarding and Visit & Rewards changes, with billing, stock, cancellation, guest-feedback and navigation regressions. No deployment, Git push, production database access or SSH window was used.

## Environment and what actually ran

Windows Application Control still rejects the unsigned native .NET test assembly. Docker Desktop was installed but stopped. Its official local Linux engine was started for these tests, using the official .NET 8 SDK and PostgreSQL 15 images. Windows security settings were not changed.

The task-owned internal Docker network contained only disposable QA containers. No production credentials, connection strings, private configuration files or real customer data were supplied. Published test binaries were copied into a runner folder without application settings, mounted read-only. PostgreSQL used temporary in-memory storage and no host-published database port. The API was reached from the internal test runner; a requested loopback API mapping was not reachable from the desktop on this internal network. The browser therefore used the website's explicitly labelled reference pricing fallback.

Actual checks included:

- Real .NET execution of unit/service/filter tests, not compilation alone.
- Two PostgreSQL reward scenarios applying the **exact `20261218180000_AddVisitRewards` migration SQL** to a pre-feature schema, followed by concurrent fifth-stamp and redemption requests, full/partial settlement, retries and unique-index enforcement.
- A real HTTP API started against a **fresh disposable database with the complete migration history**, including the new reward migration. HTTP authentication, onboarding, registration, orders, kitchen/service status transitions, visits, rewards, payments and receipts were exercised against this running application.
- `StaffLifecycleTests.NpgsqlSnapshotMatchesCurrentModel` passed after the model/snapshot alignment fixes below.
- Public desktop/mobile website checks through the browser. Authenticated reward-screen interactions were covered by component tests plus real HTTP/database tests; a complete authenticated browser click-through was not performed.

The five-day rule was tested with an injected clock for service/PostgreSQL cases and four explicitly seeded historical paid-visit fixtures followed by a real fifth visit in the HTTP scenario. These are simulated business dates, not a claim that five real days elapsed during testing.

## Verified financial evidence

The final HTTP scenario registered a customer, earned a fifth stamp, ordered/served the next visit's food, applied one free item, collected partial Cash/UPI payments and fetched the receipt. An independent SQL query checked the stored records after the test:

| Check | Actual result |
| --- | --- |
| Verified visits | 5 |
| Reward issued | 1, redeemed once |
| Two-tea bill before reward | ₹42 = ₹40 net + ₹2 tax |
| Bill after one tea is free | ₹21 = ₹20 net + ₹1 tax |
| Collected on reward bill | ₹21: ₹10 Cash + ₹11 UPI |
| Payment rows on reward bill | 2; final-payment retry did not duplicate a row |
| Opening ingredient stock | 1,000 g |
| Stock after paid fifth visit | 990 g |
| Stock after reward bill settlement | 970 g: another 20 g for the two served teas |
| Stock deduction rows for reward bill | 1 aggregated ingredient movement; no repeated deduction |
| Reward ingredient cost | ₹5 |
| Total ingredient cost on reward bill | ₹10; reward cost is included within this amount |
| Total food cost across the real fifth visit and reward bill | ₹15 |
| Waste movements | 0 |
| Receipt remaining balance | ₹0 |
| New migration actually applied | Yes, in the disposable QA database |

Applying the reward and recording the first partial payment did not reduce on-hand stock. Only final settlement consumed the reward bill's ingredients. Full-settlement tests separately confirmed identical final quantities/cost and replay protection. A free-only reward bill settles at zero, consumes one recipe portion and earns no new stamp. No-tax, inclusive and exclusive tax snapshots are exercised by backend cases.

The ₹5 promotion cost is a labelled subset of normal cost of goods. It is not added as a second expense and is not written as waste. Pending settlement cost remains pending rather than being reported as zero.

## Acceptance matrix

| Area | Checked result |
| --- | --- |
| Public annual offers | Basic ₹2,999, Plus ₹4,999, Premium ₹7,999; per outlet/year; no monthly purchase toggle; applicable taxes extra |
| Catalogue accuracy | Active standard plan filtering, actual configured capability overrides, reference fallback and empty/error handling |
| Existing subscriptions | Full seeded old subscription rows and plan definitions compare unchanged before/after onboarding and rewards; no production comparison is claimed |
| Premium trial | New tenant receives Premium despite a Basic plan hint, one calendar month, auto-renew false, hashed password and no automatic charge |
| Setup and access | Setup saves once; tenant/menu restrictions and expired-trial write rejection; existing records remain readable |
| Registration | Explicit consent, phone normalization and duplicate mobile rejection |
| Visits | Staff presence confirmation, positive paid recent dine-in bill, one stamp per customer/IST day, duplicate replay, fifth-stamp concurrency |
| Reward eligibility | Later unpaid original bill, matching served quantity-one unmodified item, stale review/payment/split restrictions |
| Redemption | Matching UI line selection, one operation submission, server replay handling, one reward/item/bill uniqueness and split blocking |
| Settlement | Full settlement, partial/final payment, retries, zero-value reward bill, immutable linked cost snapshots and ordinary recipe stock consumption |
| Regression checks | Cancellation UI/review and real PostgreSQL cancellation waste references, guest feedback, grouped navigation and access compatibility |

Existing monthly agreement fields remain stored unchanged. The yearly amounts are new-purchase offers on the website/subscription screens; no existing plan or tenant is silently converted. No real payment provider or physical printer was involved in these local tests.

## Fixes made during acceptance

1. **Customer tenant index:** made the existing `Customers(RestaurantId)` index explicit in the EF model so it matches the customer-directory migration and snapshot. No database index was removed or rebuilt.
2. **Order audit relationship:** restored the existing order-status-audit foreign key/navigation to the model snapshot. The original audit migration already creates that foreign key; no new audit-table rewrite was needed.
3. **Yearly pricing label:** corrected a replacement character in “Billed yearly - per outlet” and clarified “Paid annually.” Added a UI regression assertion for malformed replacement characters.
4. Corrected new test fixture JSON and the test harness's onboarding URL before the final successful run; these were test-fixture defects, not product behavior changes.

## Evidence and cleanup

- Final backend report: `tmp/local-full-qa-20261218/results/local-full-final.trx` — **73 executed / 73 passed / 0 failed**.
- Final frontend report: `tmp/local-full-qa-20261218/results/frontend-final.log` — **78 passed / 0 failed / 0 skipped**.
- Independent numeric evidence: `tmp/local-full-qa-20261218/results/reward-financial-evidence.json`.
- Permanent test sources: `Tablo.Api.Tests/VisitRewardsTests.cs`, `VisitRewardsPostgresTests.cs`, `VisitRewardsHttpPostgresTests.cs`; `tablo/tests/visit-rewards.test.mjs` and the related trial/pricing/regression suites.
- Every task-labelled container and the internal network were removed after evidence collection; the temporary databases disappeared with their in-memory storage. Docker Desktop was restored to its initially stopped state after confirming no other containers were running. Official downloaded images remain cached.
- The existing Vite preview on http://127.0.0.1:5192/ remains running. The temporary API/database are no longer running. The user's existing local/production data and unrelated working-tree changes were preserved.

These tests remove the earlier backend-runtime acceptance blocker for the scoped feature. Native Windows execution remains blocked, and the application database outside the disposable environment has not been migrated. Any release still requires a newly prepared combined artifact, the additive migration on the intended database, and the separately authorized release workflow. Existing prepared trial artifacts do not contain all current changes.

## Browser screenshots

Desktop annual offers and one-month trial:

![Annual pricing desktop](screenshots/local-full-qa-2026-12-18/annual-pricing-desktop.jpg)

Mobile navigation and responsive pricing:

![Annual pricing mobile](screenshots/local-full-qa-2026-12-18/annual-pricing-mobile.jpg)

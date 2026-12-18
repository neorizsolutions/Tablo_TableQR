> Later acceptance update: actual local Linux/PostgreSQL and HTTP tests now pass. See [full local acceptance report](local-full-qa-2026-12-18.md) for 78 frontend / 73 backend passes, measured billing/stock/cost evidence, fixes and cleanup. Earlier Windows-only runtime limitations below are historical; native Windows remains blocked, but the scoped feature was runtime-verified in disposable local containers.

# Visit & Rewards — local implementation

18 December 2026. Code implemented locally; not deployed, no application database migrated and no production fixtures or subscription changes made. Existing annual-plan/trial and unrelated Google/CRM working-tree changes are preserved.

## Staff workflow

Open **Guests & Rewards** at `/admin?tab=crm` as Admin or Owner. Existing `crm-loyalty` grants and standard-billing capability checks are retained. Guest Feedback remains below rewards and independent of it.

1. Select the free menu item and enable the program. A complete recipe, active ingredients and positive ingredient costs are required. Initial state is disabled.
2. Register a customer with name, Indian mobile number and explicit consent. Registration does not award stamps. Existing customer-directory phone normalization/uniqueness is reused.
3. Select a customer and a positive-value, settled, unsplit dine-in bill from the last 24 hours. Staff must explicitly confirm that customer was present. Accompanying customers may each be confirmed against the same paid bill; this does not multiply recorded sales or bill payments.
4. One stamp is allowed per customer/restaurant/IST business date, based on the bill's settlement date. Repeated confirmation of the same bill/day returns an already-counted result. Visits do not need to be consecutive. Every fifth stamp issues one reward with its own immutable menu-item/name snapshot; progress then starts at zero for the next five.
5. On a later bill created after the reward was issued, order and serve the reward item normally on a quantity-one, unmodified line. Select the available reward, review the unpaid bill and apply that one item free before payments begin. The server validates current bill revision, customer/tenant, consent and all eligibility rules.
6. Review the updated bill in normal billing and settle it there. The reward history distinguishes available, applied/pending settlement and redeemed/costed states.

This first version is deliberately staff-operated. It does not introduce public customer accounts, OTP/SMS, public QR loyalty check-ins, marketing campaigns, spending points, automatic rewards based on anonymous scans or retrospective backfill. No automatic charge or subscription conversion is added.

## Billing, inventory and cost

| Event | Bill / revenue | Stock | Reward cost |
| --- | --- | --- | --- |
| Customer registration | No change | None | None |
| Verified visit / fifth stamp | No change | None | None |
| Apply reward | Matching line becomes ₹0 and clearly says Visit reward - free; original price/name retained in reward audit | None yet; existing reservation remains | Pending settlement |
| Full settlement | Existing payment/receipt logic settles the reduced total | Normal recipe consumption, once | Linked immutable ingredient-cost snapshot, zero revenue |
| Partial payment | Reduced bill frozen by existing payment rules | None until final settlement | Pending |

The original bill's tax snapshot is used to recalculate the affected order's net subtotal, tax and total. No-tax, inclusive and exclusive cases are covered by compiled regression scenarios. Other order discounts/packaging or inconsistent historical pricing cause redemption to fail closed, retaining the reward. Tax/discount rounding residuals are assigned to the last positive-revenue costing line, so a free line cannot inherit rounding tax or discount. No existing settled receipt is rewritten.

Example scenario in backend tests: two ₹20 teas with 5% exclusive tax initially total ₹42. One reward tea becomes free, leaving ₹20 net + ₹1 tax = ₹21. Both served teas consume their recipes at settlement. If each requires 10 g of an ingredient costing ₹0.50/g, total consumption is 20 g / ₹10, with ₹5 attributed to the reward. The ₹5 is a subset of normal cost of goods; it is not added a second time. No waste movement is posted. A free-only reward bill can settle at zero and consume the item recipe, but earns no new stamp.

Reward cost is the actual settlement ingredient-cost snapshot, including existing weighted-average/FIFO/LIFO behavior, not retail price. Incomplete costing is flagged; pending costs are not shown as zero or included in recorded totals. Ingredient or recipe changes before settlement follow the existing settlement-time costing policy.

## Integrity and boundaries

- Admin/Owner only, tenant validation and existing menu/subscription filters; no anonymous customer-data endpoint.
- Table then bill then customer row locks for redemption; bill then customer locks for verification. Customer locks serialize awards/redemptions. PostgreSQL unique indexes additionally protect day/bill stamps, five-visit cycles, operation IDs, redemption item/bill and linked cost snapshots.
- One reward per bill; replay of the same operation returns success, conflicting reuse fails. Served-food cancellation guards remain intact. Applying is final in this version; no silent undo endpoint.
- Unpaid/future/old/free-only/split/non-dine-in bills cannot earn stamps. Unserved/modified/refill/cancelled/quantity-multiple lines, stale reviews, split/settled bills and bills with payments cannot receive a reward.
- Reward bills cannot be split after application; table transfer retains the same bill/item identity. Initial scope is dine-in only. Pending rewards have no automatic expiry. Disabling new stamps preserves earned rewards and their original item.
- Customer `TotalVisits`, old points balances, historical bills, existing plan prices and subscriptions are not rewritten; verified reward visits have a separate audit trail.

## Source and schema

- `Entities/VisitRewards.cs`, `Configurations/VisitRewardsConfiguration.cs`, `Services/VisitRewardsService.cs`, `Controllers/VisitRewardsController.cs`.
- `SettledBillItemCost.VisitRewardId`, inventory settlement mapping and floor split guard; existing payment and cancellation flows otherwise retained.
- Frontend `components/visit-rewards.tsx`, `services/visit-rewards.ts`, Admin CRM panel and navigation label.
- Additive migration **20261218180000_AddVisitRewards** creates program/verified-visit/reward tables and nullable cost-snapshot link, indexes, foreign keys and checks. Context and model snapshot updated. No destructive rollback; audit rows require reviewed recovery.

The migration has **not been applied**. All application instances must have the new schema before running this API version: inventory settlement and split checks also query reward records. Do not promote only the frontend as a complete working feature. Existing unrelated Google migration work must be separated deliberately when preparing any release.

## Actual verification

- **41 frontend tests passed:** four new reward UI cases plus guest-feedback, billing-profile, cancellation UI, grouped-sidebar and navigation compatibility regressions.
- TypeScript, targeted new-file ESLint, new-file formatting, frontend production build and whitespace checks passed. Existing bundle/import warnings remain.
- API and tests compile successfully, including **14 new backend cases** for duplicate/day boundaries, consent/tenant restrictions, disabled program/recipe validation, tax modes, redemption replay, stock/cost attribution, settlement replay, partial payments, zero bills, split blocking and authorization metadata.
- Backend test execution was attempted and **blocked** by Windows Application Control (`0x800711C7`); VSTest's exit code is not a passing test result. No backend runtime pass is claimed.
- The dedicated isolated PostgreSQL cluster on loopback 55447 was validated from its manifest and start attempted for migration verification. PostgreSQL could not bind loopback sockets (permission denied); it shut down and final status confirmed no server running. No schema or fixtures were written. SQL constraints/concurrency and complete authenticated browser transactions therefore remain unverified at runtime.

Release/runtime acceptance remains pending a permitted test environment: run reward tests plus `StaffLifecycleTests.NpgsqlSnapshotMatchesCurrentModel`, apply the migration to a disposable PostgreSQL database, exercise concurrent fifth-stamp/redemption requests, and verify both full and partial settlement, unchanged existing data and actual cost/stock rows. Do not bypass Application Control or use a production connection for these checks.

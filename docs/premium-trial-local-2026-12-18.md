# One-month Premium trial — local implementation, 18 December 2026

Status: local working-tree changes only. No commit, push, deployment, SSH window, schema migration or production subscription mutation was performed for this task. Existing cancellation fixes remain in the baseline; unrelated local Google/CRM changes are preserved.

## Product behavior

- New restaurants provisioned by Super Admin receive the active Premium plan's features with subscription status Trial, starting at creation and ending exactly one calendar month later (`AddMonths(1)`, UTC instant). Month-end and leap-year calendar behavior is intentional; this is not a fixed 30-day period.
- AutoRenew is false. No payment details are requested and no paid activation/collection is performed by this flow. Legacy optional onboarding PlanCode no longer overrides the initial Premium trial. A missing/inactive Premium plan fails before restaurant/admin creation instead of granting a fallback paid plan.
- The new-tenant subscription and audit log are created atomically with its restaurant/admin. No backfill, seeder change, or update to an existing restaurant's plan/status/dates/renewal settings is included.
- Trial expiration is derived at read/access time, not persisted by a background job. Due trials appear Expired in effective access, subscription details, tenant lists and overview totals. Existing Active subscriptions retain their current rules, including their original dates and auto-renew setting.
- Expired trial staff can still sign in, open the same menu/role/tenant-scoped GET views and exports, inspect subscription details and contact Support. Staff write operations are denied with TRIAL_EXPIRED; normal plan capability checks reject expired trials. QR order creation and anonymous storefront checkout also reject expired trials. Existing feedback/customer-session endpoints are not described as a blanket account lock.
- Read-only access does not grant extra employee menus or cross-tenant access. Suspended/manually expired paid accounts keep their existing access policy. The UI retains workspace visibility for expired trials, displays a clear read-only banner, and the server enforces writes. Transaction controls are not globally hidden/disabled; blocked writes receive an explicit subscription error.

## Screens and website

Super Admin onboarding explains the fixed free Premium trial and creation-time start. First-sign-in setup shows the stored trial end date. Restaurant subscription details and a workspace notice show free trial status/end date (IST), no automatic charges, paid-plan information and the manual activation/contact path. Existing paid account messaging is preserved. Staff without an administrative role are directed to their administrator.

Website homepage/header/footer, pricing introduction, trial enquiry form, getting-started copy, FAQs, trial-related policy copy and SEO descriptions now match the trial. The existing /book-demo route and enquiry API are retained: a request does not create a tenant or start a trial. Trial intent is saved in the enquiry message for the team, not silently converted into a subscription. Contact enquiries retain their existing purpose. Existing published paid-plan prices and contracts are unchanged; public package names/prices are not automatically mapped to internal provisioning plans.

GST remains independently configured per restaurant, at first setup or Restaurant Settings. Added 5%/18% shortcuts when inclusive/exclusive pricing is selected; these preserve item overrides and pricing mode. Guidance explains that hotel stars do not determine GST and the applicable treatment must be confirmed by the restaurant's accountant. No automatic star-based rate selection or new global tax rate is introduced.

## Verification and limits

- 34 targeted frontend tests passed across premium-trial, restaurant-onboarding, website-interactions, billing-profile, cancellation-ui and navigation-access compatibility suites. New rendered tests cover active/expired/free trial notices, existing paid notice behavior, GST presets preserving overrides, and trial enquiry payload/routing. Existing onboarding test harness gained the CSS loader needed by the current shared theme import; intentional trial CTA/message expectations were updated.
- TypeScript and production frontend build passed. Eight focused component/website ESLint targets passed with zero errors/warnings. Existing build-size and mixed-import warnings remain; no claim of repository-wide lint.
- Backend and test project build passed. Nine new backend test cases compile, covering calendar-month/leap boundaries, exact expiry boundary, initial Premium provisioning/audit, existing paid preservation, missing Premium plan, expired-trial GET vs POST, role/menu restrictions and cross-tenant read protection through both navigation and capability filters.
- Actual backend test execution remains BLOCKED: Windows Application Control rejected the test assembly (0x800711C7). VSTest reported no matching tests after the assembly-load rejection, despite exit code 0. This is not a runtime test pass. No security bypass or alternate production/SSH test route was attempted.
- Local browser read-only verification checked the homepage CTA, navigation to the trial request form, explanation text and layout at the browser's default viewport. No enquiry submitted, no authenticated production page changed. No mobile-specific or full backend E2E sign-off.
- Before release, execute the scoped backend tests in a trusted permitted runtime and review trial expiry on real PostgreSQL. Production deployment requires a separate request and fresh approval for any new SSH window.

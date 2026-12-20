# Customer directory repair prepared locally

Status: prepared locally on 15 December 2026; not deployed. Production Git baseline verified as `624f300251f0bf567f24656b673a5798a37590cf`.

The CRM UI requested customer endpoints that did not exist. The Customers and LoyaltyLedgerEntries entities were already in the EF snapshot, but no migration created their tables. This repair supplies list/search, detail/history, create and update endpoints, an additive storage migration, and an explicit CRM menu-access mapping for customer and restaurant-feedback endpoints. The actual live schema must be inspected before migration; stop on any unexpected pre-existing table rather than overwrite data.

Customer endpoints enforce Admin/Owner roles, tenant ownership, the existing menu/subscription filter, bounded search and input validation. Indian mobile numbers normalize to 10 digits; a unique restaurant/phone index protects concurrent creation. Records begin with zero spend/visits/points. Consent is recorded explicitly through an unchecked checkbox. No automatic order association, loyalty earning, redemption or bill discount integration is implemented by this repair.

Removed the redemption dialog containing a placeholder bill ID. The disabled redemption action explains its unavailable status. Updated wording distinguishes recorded values and selected-customer points history from automatic loyalty and restaurant-wide auditing. Existing guest feedback remains available. Sidebar restructuring is deferred.

Validation:

- Six frontend tests passed: three new CRM rendering/state tests and three existing navigation/default-access tests.
- TypeScript and production frontend build passed. Existing bundle/import warnings remain.
- API/test project compiled; API Release publish succeeded. Backend tests were not executed because of the documented Windows Application Control blocker. Build reported the existing vulnerability-feed availability and async-test warnings.
- Exact migration SQL passed against isolated PostgreSQL: both tables/indexes, tenant-specific phone uniqueness, cross-tenant same-phone support and customer FK enforcement. Transaction rolled back; isolated cluster stopped.
- Strict lint is not clean: existing formatting and legacy `any`/hook warnings in affected files. No lint rules were disabled in source.
- `git diff --check` passed. Pre-existing website-enquiries change preserved.

Release manifest and immutable API archive: `tmp/crm-repair-20261215/release-plan.json` and `backend.tar.gz`. Backend archive SHA-256: `e6d2ad8f54ee771068d6dfcc0d8887af78b3d9ea19febae9151620cdce377d1d`.

Deployment plan: obtain approval for temporary port 22 access from current egress `111.92.89.98/32`; verify live runtime and schema; take fresh private backup; apply `20261215150000_AddCustomerDirectoryStorage` under guarded transaction/advisory lock and expected baseline; promote API while retaining previous container for rollback; publish exact reviewed Git revision to `neoriz/production`; check Vercel and signed-in CRM read paths. Stop on schema drift. Roll back API container on failed health without deleting new customer data. Remove temporary SSH rule after verification. Original SSH rules verified as `111.92.89.107/32` and `111.92.89.19/32`; HTTP/HTTPS unchanged.

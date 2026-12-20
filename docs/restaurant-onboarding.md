# First sign-in for a new restaurant

Apply the Phase 1 billing migration and then `20261214030000_AddRestaurantOnboarding` before starting the updated API. Use the updated frontend with this API. No data backfill is needed.

Only the Super Admin restaurant creation endpoint writes `OnboardingPending = true`. Existing rows and seeds keep null and bypass setup. A completed restaurant has false. No decision depends on restaurant age, GSTIN or missing settings. Direct database inserts bypass provisioning unless they explicitly opt in.

The administrator or owner signs in and reviews the following information before entering staff modules.

1. Restaurant name, address, contact phone, email and optional GSTIN. Contact details do not change login credentials.
2. Business registration, food pricing, GST display, accepted counter payments, receipt contact details, bill prefix and footer. New setups initially show No GST. Review the applicable pricing before continuing. Item overrides become available in Restaurant Settings once the menu exists.
3. Review the selections and choose whether to accept orders. Order acceptance starts checked.

Back keeps the current form values. Refreshing or signing out discards unsaved input. Finish setup saves the restaurant, billing profile and acceptance setting together. Later edits use Restaurant Settings. Other staff see a waiting screen. Super Admin can identify pending restaurants in the tenant list.

The token flag triggers the UI. The API reads the database for staff module access and takes the restaurant ID from the authenticated identity. A pending token refreshes setup status when reopening the workspace. Public customer pages remain separate.

## Verification

Run the isolated PostgreSQL script described in [billing profiles](billing-profiles.md). It now applies both migrations and simulates conditional completion and rollback. Run `node --test tests/restaurant-onboarding.test.mjs` in tablo for mocked UI flows. Run `dotnet test Tablo.Api.Tests --filter FullyQualifiedName~RestaurantOnboardingTests` for the controller tests using EF InMemory.

Before rollout, verify real sign-in on an isolated API database. Create a restaurant through Super Admin, open a staff URL directly, finish setup, refresh and sign in again. Check the tenant badge, saved settings and first bill. Compare an existing restaurant and settled receipt before and after.

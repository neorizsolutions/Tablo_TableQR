> Latest decision: new offers are annual only — Basic ₹2,999, Plus ₹4,999, Premium ₹7,999 per outlet/year, plus applicable taxes. Monthly toggle removed. Subscription screens distinguish new offers from unchanged existing agreements. One-month Premium trial retained. Earlier monthly screenshots below are historical and superseded.

# Website pricing redesign — local, 18 December 2026

Preview: http://127.0.0.1:5192/pricing . Not deployed; existing restaurant subscriptions and production plan definitions unchanged.

## Approved pricing

| Plan | Monthly reference price | Outlets / tables / kitchen stations | Scope |
| --- | ---: | --- | --- |
| Basic | ₹999 | 1 / 15 / 1 | QR ordering, menu/table management, kitchen display, standard billing, basic reports |
| Plus | ₹2,499 | 3 / 40 / 2 | Staff/floor operations, split bills, mixed payments and advanced service tools |
| Premium | ₹4,999 | 10 / 100 / 5 | Inventory, recipes, purchasing, stocktakes, preparations, transfers and stock reports |

Applicable taxes are extra. The 12-month estimate is twelve times the monthly price, without a discounted annual offer or automatic annual commitment. New restaurants start with one calendar month of Premium from workspace creation, without payment details or automatic charges. Paid plan selection on an enquiry records interest, without changing the initial trial.

The new read-only anonymous GET /api/website/plans returns active standard plans' prices, limits and feature codes. Cards and all 32 comparison rows follow actual configured entitlements, including older Plus configurations missing advanced service features. Inactive/private plans and tenant contract details are excluded. API failure shows explicitly labelled reference defaults; a successful empty catalogue shows no purchasable plans. The local API is unavailable, so screenshots show reference prices.

## Services separated

| Category | Presentation |
| --- | --- |
| Software subscription | Three monthly plans with precise capability comparison and limits |
| Trial | Separate one-month Premium notice, independent of paid plan interest |
| Setup/equipment | Quoted separately; confirm hardware, imports, migration, onsite training and rollout requirements; no invented fixed setup fee |
| Connections | Require confirmation; automatic Swiggy/Zomato sync and offline billing are not advertised as ready-to-use |
| Guest feedback | Restaurant feedback distinguished from full CRM, loyalty marketing and Google review sync |

Comparison groups: six everyday POS capabilities, sixteen floor/kitchen/payment capabilities and ten inventory/purchasing capabilities. The exact mapping is in tablo/src/config/public-pricing.ts. Thermal support means print-agent support, with equipment separate; an entitlement does not certify physical hardware or a partner integration.

Navigation now groups POS, More tools, Outlet types and Resources, alongside Pricing and Contact. Links use existing pages or exact comparison/service anchors. The structure references [Petpooja pricing](https://www.petpooja.com/poss/pricing), while retaining Tablo branding, approved prices and its own services.

## Verification

34 focused frontend tests passed: catalogue normalization, configured capability differences, empty/error fallback, estimate switching, enquiry/trial copy and navigation. TypeScript, targeted ESLint, new pricing-file Prettier, production frontend build and whitespace checks passed. Existing bundle-size/import warnings remain. API/test projects compile, including the public catalogue filtering/privacy case. Backend tests did not execute: Windows Application Control blocks the unsigned assembly. Compilation is not runtime verification.

Desktop/mobile browser checks covered menus, prices, toggle, comparison anchors and layout. No enquiry submission, financial/stock fixture, subscription write, push or deployment occurred. These working-tree changes are newer than prepared trial commit 2f6e626; its artifacts must be rebuilt for a combined release. Fresh SSH approval and isolated backend runtime verification remain pending.

## Screenshots

![Desktop pricing](screenshots/website-pricing-2026-12-18/desktop-pricing.png)

![POS dropdown](screenshots/website-pricing-2026-12-18/desktop-navigation.png)

![Feature comparison](screenshots/website-pricing-2026-12-18/feature-comparison.png)

![Service scope](screenshots/website-pricing-2026-12-18/service-scope.png)

![Mobile pricing](screenshots/website-pricing-2026-12-18/mobile-pricing.png)

## Annual revision verification

11 focused annual-pricing/trial frontend tests passed. TypeScript, targeted ESLint, production frontend build and API/test compilation passed. Backend runtime tests remain blocked by Windows Application Control. Existing stored plan prices/subscriptions and legacy MRR calculations remain unchanged; annual offers are separately displayed for new purchases, without automatic conversion or charging. No deployment.

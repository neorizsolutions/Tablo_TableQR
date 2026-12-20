# Public website

The anonymous `/` page now renders the marketing website. Signed-in staff and owners still receive the existing operations overview. The public feature, solution, pricing, resource, about and enquiry routes have their own layout. All website links work on direct navigation; hosting must rewrite non-file requests to index.html (as for the existing application).

## Appearance

Default is the warm Tablo green palette. Light uses white surfaces. Dark uses deep green surfaces. The website theme selector stores `tablo-website-theme` in localStorage; blocked storage falls back gracefully. Theme variables are scoped to `.website` and do not alter staff application appearance.

## Privacy notice

The `/privacy` page documents the actual local-storage theme value, its lack of automatic expiry, browser-data clearing and storage-unavailable fallback. It distinguishes that preference from cookies and enquiry submissions. It lists the five shared contact fields, the contact message, a plan carried from a pricing link, stored consent/reference/timestamp, administrator review and correction/deletion requests. No automatic enquiry-deletion schedule is configured; the notice states this rather than inventing one. No cookie popup has been added.

Although website font files are locally hosted, the shared `index.html` still includes a Google Fonts stylesheet and preconnects for the existing application. The privacy notice retains that external-resource disclosure. The public marketing code currently includes no analytics/advertising trackers. Signed-in restaurant workspace data is outside this notice's scope.

## Enquiries

The homepage includes a compact enquiry form at `/#request-demo`, sharing the same save/error handling as the dedicated form. See [website-onboarding.md](website-onboarding.md) for the required fields, getting-started/device sections and actual captured-screen walkthroughs.

`POST /api/website/enquiries` validates and persists demo/contact enquiries. It requires contact details and consent, rejects honeypot spam, and applies a five-per-minute limit per connection IP. Behind a proxy, configure trusted forwarded headers appropriately before relying on per-client limits. The UI only confirms receipt after a successful save and does not promise a scheduled appointment or an email.

Apply migration `20261214000000_AddWebsiteEnquiries` during backend deployment. Existing AutoMigrate startup behavior also applies it when enabled. No production database changes were made during implementation.

`GET /api/website/enquiries?page=1` returns at most 50 newest-first records. Super Admin > Website enquiries provides search, demo/contact and status filters, pagination, contact details, New/Contacted/Closed status changes and notification retry. Access is restricted to platform-level SuperAdmin identities with PlatformOwner or SupportAgent operator role (legacy missing operator role defaults to PlatformOwner); tenant-bound identities cannot access it.

## Brevo enquiry notifications

New enquiries and their pending notification are saved together before the public form confirms receipt. A background worker sends a plain-text notification to `info@neorizsolutions.com`, using the existing email service. Mail failures never discard the enquiry. The worker uses database leases, five bounded attempts with exponential delay, and stable provider idempotency keys. Provider deduplication has a limited window: delivery is not guaranteed exactly once after an ambiguous failure. Sent means provider acceptance, not verified inbox delivery. Failed notifications can be retried in the inbox. Existing enquiries migrate as NotQueued, preventing an unexpected historical email backlog; administrators can explicitly send them.

Configure these server environment variables or a secure secret store, never frontend variables or committed credentials:

```text
WebsiteEnquiries__NotificationEmail=info@neorizsolutions.com
Email__BrevoApiKey=<Brevo transactional API key>
Email__FromEmail=<sender verified in Brevo>
Email__FromName=Tablo
```

Activate transactional sending and verify/authenticate the sender domain in Brevo. The recipient address is not proof of a verified sender. Remove `Email__LocalSinkDirectory` in production: that option captures files locally instead of emailing. No key or verified sender is configured in the checked local appsettings. Deploy/apply migration `20261214010000_AddWebsiteEnquiryNotifications` before running the updated API; restart after setting credentials. Both forms use the same queue. No confirmation email is sent to the visitor. See [Brevo transactional API](https://developers.brevo.com/docs/send-a-transactional-email) and [idempotency documentation](https://developers.brevo.com/docs/heterogenous-versions-batch-emails).

The privacy page discloses internal Brevo notifications and mailbox/provider copies. No cookie popup or newsletter subscription was added.

## Publishing

Set `VITE_API_URL` to the deployed API URL, including `/api`, and allow the website origin in API CORS. Deploy frontend and backend together for enquiry forms to work. Set `VITE_PUBLIC_SITE_URL` to the HTTPS public website origin to generate sitemap.xml during `npm run build`. robots.txt is always generated. Do not use the API origin for the public sitemap.

Public plan values come from `src/config/public-pricing.ts`. Copy labels first-year totals as including setup and shows renewal prices separately. Confirm actual commercial terms before publishing. Customer stories currently use explicitly illustrative service examples; replace them only with approved customer stories. The legal pages describe the implemented website flow and refer subscription terms to the purchase agreement; company-specific legal and commercial details need owner review before publication.

Page titles/descriptions are updated in the browser. This Vite SPA does not perform server rendering or static prerendering, so social-preview crawlers may use the shared HTML metadata.

## Validation

Run `npm run build` and `npx tsc --noEmit` in tablo. Run `dotnet test Tablo.Api.Tests --filter FullyQualifiedName~WebsiteEnquiryTests` from the repository root. The enquiry tests use an isolated in-memory database and do not submit real enquiries.

Validation outcome in this environment: frontend production build, TypeScript and targeted ESLint checks pass; API and test project compile. xUnit execution is blocked by Windows Application Control (0x800711C7), including outside the sandbox. The preview browser and shell cannot connect to the local Vite server, so rendered desktop/mobile and interactive theme checks remain unverified here.

## UI refresh follow-up

See website-ui-refresh.md and tablo-brand.md for the dashboard hero, interactive tour, grouped navigation, unified locally hosted font, new SVG/PNG identity and updated v2 video. The preview server was subsequently made accessible and browser validation succeeded.

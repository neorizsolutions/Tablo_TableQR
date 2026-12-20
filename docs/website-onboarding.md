# Homepage enquiries and product onboarding

## Shared enquiry layout

The homepage demo, dedicated demo page and contact page now use the same `EnquirySection` wrapper and `EnquiryForm` styling. Both purposes share the same introduction, column widths, card padding, field order and responsive breakpoints. City spans the field grid to avoid an empty half-row. The contact purpose adds a required message and uses “Send enquiry”; demo uses the five contact fields and “Request a demo.” Visible plan/time selectors and duplicate form headings/checklists have been removed. Valid plan links from pricing still populate a hidden plan field. All other optional API fields keep empty-string defaults. Contact confirmations omit the demo scheduling note.

The current React/happy-dom suite has ten passing interaction tests, including consistent layout/base fields and contact-message submission. It supersedes the older compact/full-form markup check below. Browser visual verification remains unavailable in this chat.

The homepage now contains four additions in the existing Default/Light/Dark visual system:

- A compact demo form at `/#request-demo`. Hero/header demo buttons on the homepage target this section; other routes retain the full demo page. Name, restaurant, email, phone, city and consent are required. Email is retained because the existing API requires it. Hidden empty-string plan, preferredTime and message values preserve the request contract. Honeypot, validation, submission state, errors and save-confirmed reference use the shared EnquiryForm. No backend changes or notification promises were added.
- A getting-started section at `/#getting-started`: review the setup, prepare menu/tables/staff, then run a test service. The copy describes a rollout process without promising launch times, training packages or support SLAs.
- Device guidance at `/#device-compatibility`: browser workspaces for desktop/laptop and staff/kitchen screens, QR ordering on guests' browsers, and printer setup. Receipt browser printing is distinguished from local-agent ESC/POS printing. Exact printer compatibility must be checked for the intended installation. No unsupported universal printer, offline, OS-certification or native-app claims are made.
- Real captured-screen walkthroughs at `/#product-tour`, with Billing, Kitchen and Inventory tabs, explicit steps and an enlarged screenshot dialog. They are guided screenshots, not screen-recorded videos or a live restaurant connection. All steps show existing captured interfaces and recorded data. The old illustrated interactive tour, sample workflow strip and synthetic overview slideshow are no longer mounted on the homepage, keeping the content from repeating.

## Media

The walkthroughs reuse the native lossless hero files in `public/media/admin/` and add four lossless WebP images in `public/media/walkthroughs/`. Rebuild the latter with `npm run media:walkthroughs`. The source PNGs are `output/live_cashier_desk_initial.png`, `live_kds_advanced.png`, `live_inventory_recipes.png` and `live_inventory_stocktakes.png`. The files are 47.7, 128.5, 71.4 and 50.7 KiB respectively. Images load lazily, and later steps load when selected. Full-size dialogs support Escape and return focus to their launch button. Product tabs support arrow/Home/End keys. Nothing automatically advances.

## Verification

The follow-up review adds `tests/website-interactions.test.mjs`, using React in an isolated happy-dom document with mocked fetch responses. Run `node --test tests/website-interactions.test.mjs` from `tablo`. Eight tests pass: saved reference/payload/defaults and duplicate-submit locking; invalid phone/missing consent; rate-limit feedback and retry; malformed/unconfirmed/server/network responses; whitespace validation; request timeout; all seven screenshot steps/tab reset/keyboard tabs; and enlarged-screen navigation/close/focus return. These are component interaction tests, not desktop/mobile browser rendering or live API persistence tests. All referenced screenshot files are checked locally. No real enquiries are sent.

Fixes from the review: use 16px form inputs to avoid mobile focus zoom, prevent narrow tablet form columns, enlarge walkthrough touch targets to 44px, keep dialog controls outside the scrollable screenshot region, add in-dialog step navigation and a panning hint, make the screenshot scroll region keyboard-focusable, and focus saved/error feedback. Form submission now validates its saved reference, blocks same-tick duplicates, normalizes required fields, uses an HTML-v-compatible phone pattern and ends stalled requests after 15 seconds. The existing API endpoint and database schema are unchanged.

Local browser access is still unavailable for this chat. Actual desktop/mobile screenshots, touch panning and browser-native dialog/validation behavior remain outstanding and should not be inferred from the component tests.

TypeScript, website ESLint and the production build pass. A server-rendered contract check verified the compact, full and contact form variants; required contact/consent fields; hidden API defaults; three accessible walkthrough tabs; required media assets; and setup/device text. No test enquiry was submitted and no production data changed. The check is saved at `tablo/.tmp/check-onboarding.mjs` for this workspace. Local browser access was unavailable in this chat, so desktop/mobile visual and click-through verification remains outstanding.

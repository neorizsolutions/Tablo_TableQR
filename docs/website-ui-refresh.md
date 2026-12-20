# Restaurant platform website UI refresh

The public website now leads with a responsive, illustrative restaurant dashboard rather than a photograph-only hero. It is an original Tablo implementation informed by the reference sites' hierarchy, product storytelling and grouped navigation.

The homepage includes:

- A dashboard hero, clear demo/tour/video actions, and supported-workflow assurances.
- Five interactive product tabs. POS adds items and resets the sample bill. Kitchen marks sample tickets ready. Tables displays selected table details. Inventory filters low-stock rows. Reports switches daily and weekly sample data.
- A five-stage order-to-review stepper that changes the supporting explanation and service illustration.
- Varied feature panels, concise links to staff/QR workflows, one hospitality image section, the explainer video, real pricing, FAQs and demo CTA.

All sample actions use component-local state. They do not contact restaurant APIs or create operational records. Illustrations and figures are labelled sample data. Features continue to reference eligible plans rather than making unsupported outcome claims. No customer logos, testimonials or performance results have been invented.

Navigation groups Platform, Solutions and Resources in native disclosure dropdowns, with direct Pricing/Contact links. Menus support keyboard activation, Escape dismissal and outside-pointer dismissal. Mobile has expandable grouped navigation. Tabs support arrow keys, Home/End, selected states, panel labels and focus management. Motion respects prefers-reduced-motion.

Default, Light and Dark preferences retain the existing localStorage key. Typography uses locally hosted Plus Jakarta Sans under the CSS alias Tablo Sans. The new symbol and outlined wordmark are shared by header/footer; favicon and video use the same identity. Brand details are in tablo-brand.md. The explainer is now the v2 MP4 with matching outlined typography and logo. Earlier media is archived under output/website-media/video rather than shipped in public.

Validation: TypeScript and targeted ESLint checks; production build; desktop/mobile browser checks of all five product interactions, keyboard tab activation, workflow switching, desktop and mobile dropdown navigation, theme persistence, consistent computed font families, no horizontal overflow at mobile width, brand rendering, and video metadata/captions/playback. The refreshed previews use the public website only; authenticated application flows are unchanged.

## Motion update

The public site adds one-time IntersectionObserver scroll reveals with staggered grids, hero entrance sequences, hover lifts and image zooms, chart entrance animations, form focus transitions, a scroll-progress indicator and a scrolled-header shadow. Scroll updates are requestAnimationFrame-throttled with passive listeners. Keyboard focus reveals pending content immediately. Observers/listeners are cleaned up on page changes and reduced-motion preference changes expose all content without animation. No animation dependency was added. Browser checks confirmed reveal progression, hover transforms, scroll progress and functioning interactive reports in Default/Dark themes.

## Readability and theme polish

The follow-up cleanup raises public body/navigation/control text sizes, uses more specific restaurant copy, simplifies pricing card emphasis and stacks the interactive POS menu/bill on small screens. Desktop hover cards use a frame-throttled local spotlight and limited 1.2-degree tilt. Image, panel and card reveals have distinct entrances; off-screen hero floating pauses. Horizontal reveal overflow is clipped without changing document scrolling.

Theme changes use a native View Transition circular reveal originating at the theme selector. The requested theme is tracked separately so rapid choices resolve to the last selection. Default/Light/Dark and the existing persistence key are preserved; reduced motion or unavailable APIs use the direct state update. No dependency was added. The control remains keyboard-accessible. Browser checks confirmed the native tablo-theme-wipe animation, sample billing/report interactions, spotlight coordinates/tilt and a 375px mobile viewport with 375px document width.

## Header controls

The latest theme picker is a compact 176px menu with only Default, Light and Dark rows, small icons and the selected checkmark. The heading, explanations, colour tiles and remembered-preference footer have been removed. Theme persistence and transitions remain unchanged.

The theme control is now a button-style native disclosure with Default/Light/Dark swatches, descriptions, selected checks and remembered preferences. Desktop navigation opens on mouse hover with a short exit delay and pointer-safe gap. Feature descriptions are visible in dropdowns; Pricing and Contact have hover/focus explanations. Mobile expanded links include descriptions. Native click/keyboard controls, Escape dismissal and outside-click dismissal remain. Browser checks verified theme selection, hover-open descriptions, tooltips, mobile descriptions and no mobile horizontal overflow.

## Site-wide copy and label cleanup

Follow-up: the hero's excessive desktop top padding was reduced from 93px to 38px, with 32px tablet and 26px mobile spacing. Its content aligns at the top rather than vertically centring a shorter image beside tall copy. Screenshot crossfades and card drift have been restored with a compact toolbar pause button; the removed switcher row stays removed. Seasonal effects now use subtle continuous logo snow/petals and a small hero-edge particle area rather than three static corner symbols.

The latest simplification removes the top reading-progress bar, visible scrollbar chrome, hero video/starting-price text, dotted hero background, external dashboard switcher/caption and screen counter. Scrollbars are hidden only while a public website route is mounted; native scrolling, anchors, keyboard navigation and overflow containers retain scrolling. The root class is cleaned up when leaving the marketing site. The hero uses a stable overview screenshot, with the other captured screens accessible in its enlarged dialog. The video remains in its own section under “How Tablo works.” Prices remain on the pricing cards/page.

Removed decorative uppercase eyebrow labels from the homepage, shared section headings, feature/solution details, pricing cards, media sections and final CTA. Removed the hero category dot, shield/setup badge, numbered feature-card decoration, repeated assurance strip, tour signup badge, photo slogan and dashboard authenticity badge/floating workflow slogan. The starting price remains as plain text including setup; the video link reads “See Tablo in action.” Product sections now use direct names such as Kitchen orders, Ingredient stock and Sales reports. Resource categories remain useful navigation metadata in ordinary sentence-case text. Interactive examples, recorded-workspace captions, pricing terms and video disclosure/transcript remain identifiable.

The homepage was visually checked and had zero rendered `.web-eyebrow` elements. Further browser interactions were blocked by the browser approval service's usage limit, so the rest of this pass was checked through TypeScript, targeted ESLint, source review and a production build. No restaurant application flows were changed.

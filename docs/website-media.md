# Restaurant operations media

## Current module imagery

Public pages now use product screenshots throughout, including feature cards/details, solution cards/details, the homepage service section and About. People/restaurant photography and the unused photo-based explainer component have been removed from the public page code. Historical assets below remain on disk but are not referenced by public pages.

`ModuleImage` uses eight module-specific, native-resolution lossless WebP crops in `/media/modules/`: overview, billing, kitchen, inventory, reports, staff, tables and menu/QR management. Crops remove the navigation sidebar and unused space. Files are approximately 29–139 KB, lazy loaded with explicit dimensions; no upscaling, photographic cropping or hover zoom is applied. Frames follow Default/Light/Dark theme colors; captured product interfaces retain their original appearance. Screens show recorded workspace data, not live totals. Rebuild with `node scripts/build-module-images.mjs` from `tablo/`; the script also writes `module-images.json` with matching dimensions. Existing hero screenshots and product walkthroughs remain intact.

## Historical media generation

The public site now leads with full restaurant POS and operations. Four new built-in image_gen photographs depict POS billing, kitchen coordination, inventory planning and waiter table service. Device screens are illustrative concepts, not Tablo screenshots. The old QR-only hero and food thumbnail are no longer imported by the public website. Existing application imagery is untouched.

## Delivered assets

The homepage now uses the real captured-screen walkthroughs documented in [website-onboarding.md](website-onboarding.md). The older synthetic narrated overview and its component remain available in the repository but are no longer mounted on the homepage.

Production files: `tablo/public/media/restaurant/`.

Each photograph has 480, 800, 1200 and 1600px variants in AVIF and WebP. `RestaurantImage` uses picture, srcset and sizes with explicit dimensions. Only the hero is eager/high priority; other images lazy-load and decode asynchronously. AVIF files range from 12.4 to 87.9 KiB; WebP fallback files range from 21.4 to 157.7 KiB. Sources were 2.18-2.44 MiB PNGs. Formats/size reductions are recorded in `output/website-media/image-sizes.json`.

The MP4 overview runs approximately 74 seconds, at 1280x720, 24fps, H.264/AAC, approximately 1.8 MiB. It includes six narrated sections: introduction, table service, kitchen preparation, billing, inventory/reporting, and requesting a demo. Synthetic narration uses the installed Windows voice. Captions are English WebVTT, with a text transcript on the page. It is an illustrative narrated slideshow with gentle motion and fades, not a live product recording.

The video/source/track elements are mounted only after a deliberate Play action. Before that, the visitor loads an optimized responsive poster. Native controls, inline playback, captions and a transcript are available. MP4 uses faststart for progressive playback. No external video player or tracking script is added.

## Rebuilding

The homepage hero uses actual captured Tablo interfaces. Current v2 files preserve native resolution (1400 or 1440px) and lossless WebP encoding, 42.1–129.2 KiB per full screen. Decoded RGBA pixels match all four original PNGs exactly. Resized/AVIF v1 files are retained but no longer consumed by this hero. Native files are smaller than antialiased resized lossless versions, so the hero and enlarged viewer share the original-resolution image. These are recorded workspace data, not live restaurant totals. The captured application retains its original appearance within all three website themes.

The hero crossfades between Overview, Billing, Kitchen and Inventory every 6.5 seconds. It preloads the next screen and keeps the current screen visible until its replacement is decoded. A small play/pause icon is inside the browser-style toolbar; the external switcher/caption/counter remain removed. Autoplay and the floating sales card pause during hover, keyboard interaction, enlarged preview, off-screen/hidden-tab states and reduced motion. Clicking the screenshot opens a keyboard-accessible dialog with next/previous screens and recorded-workspace context. The text-bearing screenshot remains flat, without 3D rotation or scaling animation. The sales card is a separate lossless crop. Small UI text is best viewed using the enlarged preview.

Run `npm run media:admin` to rebuild these assets from the existing captures in `output/`: `live_dashboard_verified.png`, `pos-billing-desktop.png`, `live_kds_queue.png` and `live_inventory_ingredients.png`. Size measurements are in `output/website-media/admin-image-sizes.json`.

From `tablo`:

- `npm run media:images` rebuilds image variants from `output/website-media/source/`.
- `npm run media:narrate` produces offline WAV narration on Windows using System.Speech.
- `npm run media:video` builds the MP4 and captions from the scene JSON and narration WAVs.

Sharp and ffmpeg-static are authoring dependencies. They are not part of the runtime browser bundle. Media is committed/published as static files; normal frontend builds do not regenerate media. Bump the `v1` suffix and component URLs if replacing cached production media later.

Sources and rendered intermediates are saved at `output/website-media/`. The story and spoken text are in `tablo/scripts/website-video-scenes.json`. Keep `src/website/video-transcript.ts` aligned with narration when editing the story.

## Verification

The final video decodes without FFmpeg errors. Browser checks confirmed real playback (73.74 seconds, media ready state 4, no media error, English caption track present), saved Light/Dark theme choices, and a mobile page without horizontal overflow. The video is absent from the DOM until Play. Images, POS scenes and video captions were inspected in the preview. Frontend build, TypeScript and targeted ESLint checks are run after the media changes. Previous backend test policy restrictions are unrelated to this media-only update.

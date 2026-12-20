# Scheduled website festival accents

The public website uses `tablo/src/website/festival-calendar.ts` for 22 major Indian/Kerala celebrations. It covers Christmas, New Year, Republic Day, Independence Day, Kerala Piravi, Pongal/Sankranti, Maha Shivaratri, Holi, Ugadi/Gudi Padwa, Eid al-Fitr, Ram Navami, Easter, Vishu, Buddha Purnima, Eid al-Adha, Onam, Raksha Bandhan, Sreekrishna Jayanthi/Janmashtami, Ganesh Chaturthi, Navratri/Vijayadashami, Diwali and Guru Nanak Jayanti.

Only the header logo and a small homepage hero edge are decorated. There are no greetings, banners, popups, badges, full-page snow or theme replacements. The footer stays plain. Inline SVGs and CSS particles are decorative and pointer-transparent. Default, Light and Dark retain their palette and storage preferences. Christmas uses a red/white hat and continuous tiny snow around the wordmark, with a few snow particles at the hero edge, following the supplied Leadmetrics visual reference. Other festivals use small drifting petals/leaves or softly shimmering lights. Mobile reduces the particle count. Motion pauses in hidden tabs/off-screen hero accents. Reduced-motion preferences hide atmospheric snow and keep other accents static. No animation dependency was added.

## Scheduling and maintenance

- India-time (`Asia/Kolkata`) boundaries are inclusive. The page re-evaluates at the next India midnight, on focus and when a hidden tab becomes visible. Timers/listeners are removed on unmount. Signed-in restaurant application pages are unaffected.
- `festivalSettings.enabled` disables everything. `regions` sets the site's audience (`IN` and `IN-KL` by default), without visitor location detection. `override` accepts `auto`, `off` or a festival ID. Each event has its own `enabled` and `priority`. Highest priority wins; IDs break ties. Kerala events take precedence over overlapping general events; national days have highest priority. Only one effect appears at a time.
- Fixed annual windows repeat, including New Year's cross-year window. Christmas decoration runs 14–27 December. These are decorative windows, not holiday-date claims.
- Movable windows cover 2026 and 2027 only. **Review and add the next year before publishing that year's calendar.** Unknown years do not reuse old lunar dates. Eid dates follow the published Kerala calendar and remain subject to moon-sighting announcements. Update them when local dates change. Vishu follows the Kerala state date. Diwali's window includes Kerala and national observance dates.
- Settings are managed in the source calendar and require a frontend deployment. This version does not add a SuperAdmin management screen, cron job or external calendar API. No location permissions, cookies, tracking or festival preference storage are introduced.

## Date sources

Reviewed 14 December 2026:

- [PIB 2026 holidays in Kerala](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2187285&lang=2&reg=48)
- [PIB 2027 holidays in Kerala](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2333136&lang=2&reg=48)
- [Kerala Government 2026 notification](https://gad.kerala.gov.in/sites/default/files/inline-files/public-holidays-2026_0.pdf)
- [Kerala Government 2027 diary](https://gad.kerala.gov.in/sites/default/files/inline-files/diary27.pdf)

The display windows intentionally extend around some festival dates. They do not declare public holidays or restaurant opening hours.

## Preview

Development-only examples: `http://localhost:5174/?festival=christmas`, `?festival=onam`, `?festival=vishu`, `?festival=diwali`, and `?festival=off`. Unknown IDs fail to the plain design. Production ignores URL previews. Previews do not change saved theme or browser storage, and add no visible settings UI.

The SVG/PNG artwork proof at `output/brand/festival-artwork-preview.*` compares representative accents on all three backgrounds. It is artwork, not a browser screenshot.

## Verification

Run `node --test tests/festival-effects.test.mjs tests/website-interactions.test.mjs` from `tablo`. Nineteen isolated tests cover midnight activation/expiry, cross-year windows, unknown-year fallback, regions/priorities, switches, valid calendar entries, all motifs/particle counts, unchanged theme/storage, development previews, production isolation, form/walkthrough interactions, and restored hero autoplay/loading/pause/reduced-motion handling. Browser visual testing remains unavailable in this chat; the three-theme SVG artwork proof was inspected in the first pass.

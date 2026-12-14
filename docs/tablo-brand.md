# Selected identity: Green Tablo (v4)

The user selected concept 03 from the AI-generated comparison board. The production artwork reconstructs that concept as native SVG geometry: heavy rounded Tablo lettering, broad capital T, and a lime serving detail in its transparent opening. The symbol is the same standalone T. Glyph contours were cleaned for consistent small-size rendering. The production design contains no font dependencies or raster image embeds.

Current files in tablo/public/brand: tablo-wordmark-v4, tablo-symbol-v4, tablo-lockup-v4 and tablo-wordmark-mono-v4 in SVG and transparent PNG, each with inverse variants. Symbol PNGs are 1024px wide; other PNGs are 2400px wide. tablo-favicon-v4.svg and apple-touch-icon-v4.png are the browser icons.

The header/footer use the complete wordmark without a repeated T symbol. Compact branding uses the symbol. Default and Light use green #00562E with lime #A8D70C; Dark uses ivory #F2F7ED with the same lime accent. The opening stays transparent over any surface. Preserve aspect ratio and allow at least one quarter of the T stem width as clear space. Prefer the wordmark at 112px or wider and the symbol at 24px or larger.

Rebuild with npm run brand:build (scripts/build-tablo-brand-v4.mjs). Preview: output/brand/Tablo-green-v4-preview.png. Package: output/brand/Tablo-green-brand-kit-v4.zip. Source concept: output/brand/concepts/Tablo-three-directions-refined.png, row 03.

Previous directions below are retained for history; the website uses v4.
# Current identity: Tablo wordmark and symbol (v3)

The primary wordmark is now a bold, title-case `Tablo` logotype, outlined from Plus Jakarta Sans ExtraBold with adjusted optical spacing. It works independently of the dining-table symbol. It is original brand typesetting, not a copy of any company shown in the reference. The dining-table symbol remains the standalone normal logo. A combined lockup is provided for use together.

Current exports are `tablo/public/brand/tablo-wordmark-v3`, `tablo-symbol-v3` and `tablo-lockup-v3` in SVG and transparent PNG, with inverse versions. Black and white standalone wordmarks are also included. Keep the wordmark at least 72px wide. The font license is public/fonts/OFL.txt. The website header and footer now use the v3 wordmark.

Preview: output/brand/Tablo-brand-v3-preview.png. Download: output/brand/Tablo-brand-kit-v3.zip. Rebuild with npm run brand:build. The v3 script preserves the existing v2 symbol geometry; keep the v2 symbol SVG sources alongside the script.

The following notes document the previous v2 wordmark and the retained symbol.
# Tablo: Open Table identity (v2)

The current website uses an original geometric dining-table symbol: a central table surrounded by four seats. It represents the people and connected operations around restaurant service. Rounded corners and a restrained forest/soft-lime palette connect it to the website. The custom lowercase wordmark has a single-storey a, circular bowls and curved t/l terminals. Every letter is SVG geometry, independent of installed fonts.

This is native vector artwork, not an AI-generated raster or stock logo. The previous identity remains available without the v2 suffix.

## Deliverables

`tablo/public/brand/` contains `tablo-symbol-v2`, `tablo-wordmark-v2`, `tablo-lockup-v2` and `tablo-symbol-mono-v2` as SVG and transparent PNG. Each has an inverse counterpart. Symbol PNGs are 1024px; wordmark and lockup PNGs are 2400px wide. Use SVG on the web and PNG where vectors are unsupported. The favicon and Apple touch icon use the new symbol. Website header and footer automatically use inverse artwork in Dark mode.

`output/brand/Tablo-brand-v2-preview.png` presents the identity. `output/brand/Tablo-brand-kit-v2.zip` contains the current exports, preview and guide.

## Usage

- Forest: `#184A37`; lime: `#DCF3A1`; inverse wordmark: `#F2F7ED`.
- Keep at least 16 units of clear space around the 64-unit symbol.
- Minimum symbol size: 16px; prefer 24px or larger. Keep the whole lockup at least 120px wide.
- Preserve aspect ratio, seat spacing and colours. Avoid shadows inside the logo.
- Use inverse assets on dark surfaces and the mono symbol for single-ink use.

The website body font remains locally hosted Plus Jakarta Sans / Tablo Sans. The logo lettering is a separate custom brand asset.

Run `npm run brand:build` from `tablo` to regenerate the identity using `scripts/build-tablo-brand-v2.mjs`.

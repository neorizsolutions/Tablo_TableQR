import sharp from "sharp";
import { openSync } from "fontkit";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "public/brand");
const delivery = path.join(root, "../output/brand");
const sheetFont = openSync(path.join(root, "public/fonts/plus-jakarta-sans-latin-variable.woff2"));
function label(text, x, y, size, centered = false) {
  const run = sheetFont.layout(text);
  const scale = size / sheetFont.unitsPerEm;
  let pen = 0;
  const paths = run.glyphs
    .map((glyph, index) => {
      const p = run.positions[index];
      const outline = `<path d="${glyph.path.toSVG()}" transform="translate(${pen + p.xOffset} ${p.yOffset})"/>`;
      pen += p.xAdvance;
      return outline;
    })
    .join("");
  return `<g fill="#52665b" transform="translate(${x - (centered ? (pen * scale) / 2 : 0)} ${y}) scale(${scale} ${-scale})">${paths}</g>`;
}
await Promise.all([mkdir(target, { recursive: true }), mkdir(delivery, { recursive: true })]);
const svg = (body, width, height) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;

// Open Table: a dining table with four seats. The shared corner radius and
// deliberate gaps make the mark legible at favicon size, without QR imagery.
const symbol = (mono = false, inverse = false) => {
  const base = inverse ? "#dcf3a1" : "#184a37";
  const table = inverse ? "#184a37" : "#ffffff";
  const seats = mono ? table : inverse ? "#184a37" : "#dcf3a1";
  return `<rect width="64" height="64" rx="20" fill="${base}"/>
    <rect x="21" y="21" width="22" height="22" rx="7" fill="${table}"/>
    <g fill="${seats}"><rect x="24" y="10" width="16" height="6" rx="3"/>
    <rect x="24" y="48" width="16" height="6" rx="3"/>
    <rect x="10" y="24" width="6" height="16" rx="3"/>
    <rect x="48" y="24" width="6" height="16" rx="3"/></g>`;
};

// Bespoke lowercase lettering, not live type: open t, single-storey a,
// rounded b, curved l and circular o share a 7.5-unit pen and 14-unit bowls.
const word = (
  ink,
) => `<g fill="none" stroke="${ink}" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round">
  <path d="M16 13v31c0 8 4 12 12 10M5 27h25"/>
  <path d="M69 27v28M69 41a14 14 0 1 1-28 0 14 14 0 0 1 28 0"/>
  <path d="M88 12v43M88 41a14 14 0 1 0 28 0 14 14 0 0 0-28 0"/>
  <path d="M135 12v33q0 10 10 10"/>
  <circle cx="172" cy="41" r="14"/>
</g>`;

for (const inverse of [false, true]) {
  const suffix = inverse ? "-inverse" : "";
  const ink = inverse ? "#f2f7ed" : "#184a37";
  for (const [name, body, width] of [
    ["symbol", symbol(false, inverse), 64],
    ["wordmark", word(ink), 193],
    ["lockup", `${symbol(false, inverse)}<g transform="translate(80 0)">${word(ink)}</g>`, 273],
    ["symbol-mono", symbol(true, inverse), 64],
  ]) {
    const content = svg(body, width, 64);
    const file = `tablo-${name}-v2${suffix}`;
    await writeFile(path.join(target, `${file}.svg`), content);
    await sharp(Buffer.from(content))
      .resize({ width: name.startsWith("symbol") ? 1024 : 2400 })
      .png()
      .toFile(path.join(target, `${file}.png`));
  }
}
await sharp(path.join(target, "tablo-symbol-v2.svg"))
  .resize(180, 180)
  .png()
  .toFile(path.join(target, "apple-touch-icon-v2.png"));
const sheet = svg(
  `<rect width="1440" height="1000" fill="#f7f8f2"/>
  ${label("TABLO / OPEN TABLE IDENTITY", 80, 80, 16)}
  <g transform="translate(310 180) scale(3)">${symbol()}<g transform="translate(80 0)">${word("#184a37")}</g></g>
  ${label("One table. Every part of service, connected.", 720, 440, 22, true)}
  <rect x="40" y="520" width="660" height="300" rx="24" fill="#184a37"/>
  <g transform="translate(155 610) scale(1.6)">${symbol(false, true)}<g transform="translate(80 0)">${word("#f2f7ed")}</g></g>
  <rect x="740" y="520" width="660" height="300" rx="24" fill="#fff"/>
  <g transform="translate(870 615) scale(1.5)">${word("#184a37")}</g>
  <g transform="translate(80 880)">${symbol()}<g transform="translate(96 16) scale(.5)">${symbol()}</g><g transform="translate(160 24) scale(.25)">${symbol()}</g></g>
  ${label("Original geometric symbol · Custom-drawn lettering · SVG + transparent PNG", 340, 916, 18)}`,
  1440,
  1000,
);
await writeFile(path.join(delivery, "Tablo-brand-v2-preview.svg"), sheet);
await sharp(Buffer.from(sheet)).png().toFile(path.join(delivery, "Tablo-brand-v2-preview.png"));
console.log("Created v2 symbol, custom wordmark, lockups, mono/inverse variants and brand sheet.");

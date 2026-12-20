import { openSync } from "fontkit";
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "public/brand");
await mkdir(output, { recursive: true });
const font = openSync(path.join(root, "public/fonts/plus-jakarta-sans-extrabold.ttf"));
const run = font.layout("tablo");
let pen = 0;
const glyphs = run.glyphs
  .map((glyph, index) => {
    const position = run.positions[index];
    const element = `<path d="${glyph.path.toSVG()}" transform="translate(${pen + position.xOffset},${position.yOffset})"/>`;
    pen += position.xAdvance - 32;
    return element;
  })
  .join("");
const wordWidth = pen * 0.047;
const symbol = (background, foreground) =>
  `<rect width="64" height="64" rx="18" fill="${background}"/><path d="M15 24a6 6 0 0 1 6-6h22a6 6 0 0 1 0 12H21a6 6 0 0 1-6-6Z" fill="${foreground}"/><path d="M28 28h8v16a4 4 0 0 1-8 0Z" fill="${foreground}"/><circle cx="13" cy="43" r="4" fill="${foreground}"/><circle cx="51" cy="43" r="4" fill="${foreground}"/><path d="M13 34v2m38-2v2" stroke="${foreground}" stroke-width="3" stroke-linecap="round"/>`;
const svg = (content, width, height) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;
for (const inverse of [false, true]) {
  const suffix = inverse ? "-inverse" : "";
  const ink = inverse ? "#f2f6ed" : "#173d2c";
  const mark = symbol(inverse ? "#d9ef88" : "#245a3d", inverse ? "#173d2c" : "#e4f5ad");
  const word = `<g fill="${ink}" transform="translate(1 48) scale(.047 -.047)">${glyphs}</g>`;
  const lockup = `${mark}<g transform="translate(80 0)">${word}</g>`;
  for (const [name, body, width, height] of [
    ["symbol", mark, 64, 64],
    ["wordmark", word, Math.ceil(wordWidth + 4), 64],
    ["lockup", lockup, Math.ceil(wordWidth + 84), 64],
  ]) {
    const content = svg(body, width, height);
    await writeFile(path.join(output, `tablo-${name}${suffix}.svg`), content);
    await sharp(Buffer.from(content))
      .resize({ width: name === "symbol" ? 512 : 1200 })
      .png()
      .toFile(path.join(output, `tablo-${name}${suffix}.png`));
  }
}
await sharp(path.join(output, "tablo-symbol.svg"))
  .resize(180, 180)
  .png()
  .toFile(path.join(output, "apple-touch-icon.png"));
console.log("Created SVG and transparent PNG symbol, wordmark and lockups in public/brand.");

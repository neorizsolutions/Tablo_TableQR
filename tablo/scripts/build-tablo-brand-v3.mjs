import { openSync } from "fontkit";
import sharp from "sharp";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "public/brand");
const output = path.join(root, "../output/brand");
await mkdir(output, { recursive: true });
const font = openSync(path.join(root, "public/fonts/plus-jakarta-sans-extrabold.ttf"));
const run = font.layout("Tablo");
let pen = 0;
let minX = Infinity,
  maxX = -Infinity,
  minY = Infinity,
  maxY = -Infinity;
const outlines = run.glyphs
  .map((glyph, i) => {
    const p = run.positions[i];
    const x = pen + p.xOffset;
    const box = glyph.path.bbox;
    minX = Math.min(minX, x + box.minX);
    maxX = Math.max(maxX, x + box.maxX);
    minY = Math.min(minY, box.minY + p.yOffset);
    maxY = Math.max(maxY, box.maxY + p.yOffset);
    const body = `<path d="${glyph.path.toSVG()}" transform="translate(${x} ${p.yOffset})"/>`;
    // Optical spacing makes the capital T and round letters a compact brand unit.
    pen += p.xAdvance - (i === 0 ? 55 : 25);
    return body;
  })
  .join("");
const scale = 44 / (maxY - minY);
const width = Math.ceil((maxX - minX) * scale + 8);
const svg = (body, w, h) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const word = (ink) =>
  `<g fill="${ink}" transform="translate(${4 - minX * scale} ${10 + maxY * scale}) scale(${scale} ${-scale})">${outlines}</g>`;
const marks = {};
for (const inverse of [false, true]) {
  const suffix = inverse ? "-inverse" : "";
  const source = await readFile(path.join(target, `tablo-symbol-v2${suffix}.svg`), "utf8");
  const mark = source.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  marks[inverse ? "dark" : "light"] = mark;
  const ink = inverse ? "#f2f7ed" : "#184a37";
  for (const [name, body, w] of [
    ["wordmark", word(ink), width],
    ["symbol", mark, 64],
    ["lockup", `${mark}<g transform="translate(82 0)">${word(ink)}</g>`, width + 82],
    ["wordmark-mono", word(inverse ? "#ffffff" : "#000000"), width],
  ]) {
    const content = svg(body, w, 64);
    const nameBase = `tablo-${name}-v3${suffix}`;
    await writeFile(path.join(target, `${nameBase}.svg`), content);
    await sharp(Buffer.from(content))
      .resize({ width: name === "symbol" ? 1024 : 2400 })
      .png()
      .toFile(path.join(target, `${nameBase}.png`));
  }
}
const sheet = svg(
  `<rect width="1440" height="860" fill="#f7f8f2"/>
  <rect x="48" y="48" width="880" height="440" rx="24" fill="white"/>
  <g transform="translate(${488 - width * 2.1} 130) scale(4.2)">${word("#184a37")}</g>
  <rect x="952" y="48" width="440" height="440" rx="24" fill="#edf2e8"/>
  <g transform="translate(1060 156) scale(3.5)">${marks.light}</g>
  <rect x="48" y="512" width="1344" height="300" rx="24" fill="#184a37"/>
  <g transform="translate(${720 - (width + 82) * 1.2} 585) scale(2.4)">${marks.dark}<g transform="translate(82 0)">${word("#f2f7ed")}</g></g>`,
  1440,
  860,
);
await writeFile(path.join(output, "Tablo-brand-v3-preview.svg"), sheet);
await sharp(Buffer.from(sheet)).png().toFile(path.join(output, "Tablo-brand-v3-preview.png"));
console.log(
  `Created separate Tablo wordmark (${width}x64), symbol and combined lockup, in SVG and PNG.`,
);

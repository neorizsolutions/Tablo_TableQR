import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "public/brand");
const output = path.join(root, "../output/brand");
await Promise.all([mkdir(target, { recursive: true }), mkdir(output, { recursive: true })]);
const svg = (body, width, height) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;

// Production vector reconstruction of the selected green concept (row 03).
// The T's serving-pass opening is transparent, not painted in a background colour.
const tShape = `M32 0H232A32 32 0 0 1 232 64H182V170Q182 196 156 196H108Q82 196 82 170V64H32A32 32 0 0 1 32 0Z`;
const t = (ink, accent, id) =>
  `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="264" height="196"><rect width="264" height="196" fill="white"/><path d="M97 82V72a35 35 0 0 1 70 0v10q0 8-8 8h-54q-8 0-8-8Z" fill="black"/></mask></defs><path d="${tShape}" fill="${ink}" mask="url(#${id})"/><path d="M128 39h8v20h-8Z M108 80a24 24 0 0 1 48 0Z" fill="${accent}"/>`;
const ring = (x, y, outer, inner, ink) =>
  `<path fill="${ink}" fill-rule="evenodd" d="M${x + outer} ${y}a${outer} ${outer} 0 1 0 ${-outer * 2} 0a${outer} ${outer} 0 1 0 ${outer * 2} 0ZM${x + inner} ${y}a${inner} ${inner} 0 1 0 ${-inner * 2} 0a${inner} ${inner} 0 1 0 ${inner * 2} 0Z"/>`;
const word = (ink, accent, id) =>
  `${t(ink, accent, id)}<rect x="334" y="58" width="48" height="138" rx="24" fill="${ink}"/>${ring(290, 126, 72, 30, ink)}<rect x="390" width="50" height="196" rx="25" fill="${ink}"/>${ring(470, 126, 72, 30, ink)}<rect x="554" width="54" height="196" rx="27" fill="${ink}"/>${ring(702, 126, 72, 30, ink)}`;

for (const inverse of [false, true]) {
  const suffix = inverse ? "-inverse" : "";
  const ink = inverse ? "#f2f7ed" : "#00562e";
  const accent = "#a8d70c";
  for (const [name, body, width, height] of [
    ["symbol", t(ink, accent, "symbol-cut"), 264, 196],
    ["wordmark", word(ink, accent, "word-cut"), 778, 200],
    [
      "lockup",
      `${t(ink, accent, "lockup-symbol-cut")}<g transform="translate(340 0)">${word(ink, accent, "lockup-word-cut")}</g>`,
      1118,
      200,
    ],
    [
      "wordmark-mono",
      word(inverse ? "#ffffff" : "#000000", inverse ? "#ffffff" : "#000000", "mono-cut"),
      778,
      200,
    ],
  ]) {
    const content = svg(body, width, height);
    const filename = `tablo-${name}-v4${suffix}`;
    await writeFile(path.join(target, `${filename}.svg`), content);
    await sharp(Buffer.from(content))
      .resize({ width: name === "symbol" ? 1024 : 2400 })
      .png()
      .toFile(path.join(target, `${filename}.png`));
  }
}
const favicon = svg(
  `<rect width="256" height="256" rx="60" fill="#e4f5ad"/><g transform="translate(22 49) scale(.8)">${t("#00562e", "#00562e", "favicon-cut")}</g>`,
  256,
  256,
);
await writeFile(path.join(target, "tablo-favicon-v4.svg"), favicon);
await sharp(Buffer.from(favicon))
  .resize(180, 180)
  .png()
  .toFile(path.join(target, "apple-touch-icon-v4.png"));
const preview = svg(
  `<rect width="1440" height="800" fill="#f7f8f2"/><rect x="40" y="40" width="950" height="380" rx="24" fill="white"/><g transform="translate(130 135)">${word("#00562e", "#a8d70c", "preview-word-cut")}</g><rect x="1010" y="40" width="390" height="380" rx="24" fill="#edf2e8"/><g transform="translate(1073 132)">${t("#00562e", "#a8d70c", "preview-symbol-cut")}</g><rect x="40" y="450" width="1360" height="310" rx="24" fill="#10261c"/><g transform="translate(220 510) scale(1.25)">${word("#f2f7ed", "#a8d70c", "preview-inverse-cut")}</g>`,
  1440,
  800,
);
await writeFile(path.join(output, "Tablo-green-v4-preview.svg"), preview);
await sharp(Buffer.from(preview)).png().toFile(path.join(output, "Tablo-green-v4-preview.png"));
console.log(
  "Created selected green Tablo identity as SVG, transparent PNG, inverse variants and favicon.",
);

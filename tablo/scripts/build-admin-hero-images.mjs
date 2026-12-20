import sharp from "sharp";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const target = path.join(root, "tablo/public/media/admin");
await mkdir(target, { recursive: true });
const sources = {
  overview: "live_dashboard_verified.png",
  billing: "pos-billing-desktop.png",
  kitchen: "live_kds_queue.png",
  inventory: "live_inventory_ingredients.png",
};
const report = [];
for (const [name, file] of Object.entries(sources)) {
  const input = path.join(root, "output", file);
  const metadata = await sharp(input).metadata();
  for (const width of [metadata.width]) {
    for (const format of ["webp"]) {
      const output = path.join(target, `${name}-${width}-v2.${format}`);
      let image = sharp(input).rotate().resize({ width, withoutEnlargement: true });
      // UI text needs lossless encoding; never upscale a captured screen.
      image = image.webp({ lossless: true, effort: 6 });
      await image.toFile(output);
      report.push({
        file: path.basename(output),
        bytes: (await stat(output)).size,
        source: file,
        sourceWidth: metadata.width,
        sourceHeight: metadata.height,
      });
    }
  }
}
await sharp(path.join(root, "output", sources.overview))
  .extract({ left: 280, top: 392, width: 272, height: 183 })
  .webp({ lossless: true, effort: 6 })
  .toFile(path.join(target, "overview-sales-v2.webp"));
await writeFile(
  path.join(root, "output/website-media/admin-image-sizes.json"),
  JSON.stringify(report, null, 2),
);
console.table(report.map((r) => ({ file: r.file, KB: (r.bytes / 1024).toFixed(1) })));

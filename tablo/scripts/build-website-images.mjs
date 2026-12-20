import sharp from "sharp";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const source = path.join(root, "output/website-media/source");
const target = path.join(root, "tablo/public/media/restaurant");
await mkdir(target, { recursive: true });
const report = [];
for (const name of ["restaurant-pos", "kitchen", "inventory", "table-service"]) {
  const input = path.join(source, `${name}.png`);
  for (const width of [480, 800, 1200, 1600]) {
    for (const format of ["avif", "webp"]) {
      const output = path.join(target, `${name}-${width}-v1.${format}`);
      let image = sharp(input).rotate().resize({ width, withoutEnlargement: true });
      image =
        format === "avif"
          ? image.avif({ quality: 48, effort: 6 })
          : image.webp({ quality: 76, effort: 6 });
      await image.toFile(output);
      report.push({
        file: path.basename(output),
        bytes: (await stat(output)).size,
        sourceBytes: (await stat(input)).size,
      });
    }
  }
}
await writeFile(
  path.join(root, "output/website-media/image-sizes.json"),
  JSON.stringify(report, null, 2),
);
console.table(
  report.map((r) => ({
    file: r.file,
    KB: (r.bytes / 1024).toFixed(1),
    reduction: `${(100 - (r.bytes / r.sourceBytes) * 100).toFixed(1)}%`,
  })),
);

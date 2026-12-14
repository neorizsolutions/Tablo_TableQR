import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const target = path.join(root, "tablo/public/media/walkthroughs");
await mkdir(target, { recursive: true });
for (const [name, source] of [
  ["billing-tables", "live_cashier_desk_initial.png"],
  ["kitchen-preparing", "live_kds_advanced.png"],
  ["inventory-recipes", "live_inventory_recipes.png"],
  ["inventory-stocktake", "live_inventory_stocktakes.png"],
]) {
  const result = await sharp(path.join(root, "output", source))
    .webp({ lossless: true, effort: 6 })
    .toFile(path.join(target, `${name}-v1.webp`));
  console.log(`${name}: ${result.width}x${result.height}, ${(result.size / 1024).toFixed(1)} KiB`);
}

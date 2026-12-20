import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const target = path.join(root, "tablo/public/media/modules");
await mkdir(target, { recursive: true });
// Crop navigation and unused space; preserve native interface pixels.
const sources = {
  overview: ["live_dashboard_verified.png", 280, 24, 1120, 740],
  billing: ["pos-billing-desktop.png", 280, 24, 1120, 860],
  kitchen: ["live_kds_queue.png", 280, 24, 1096, 760],
  inventory: ["live_inventory_ingredients.png", 280, 24, 1096, 740],
  reports: ["live_payment_reports.png", 280, 24, 1096, 740],
  staff: ["live_staff_management.png", 280, 24, 1096, 480],
  tables: ["live_staff_order_grid.png", 280, 24, 1136, 500],
  menu: ["live_menu_management_initial.png", 280, 24, 1096, 740],
};
const manifest = {};
for (const [name, [source, left, top, width, height]] of Object.entries(sources)) {
  await sharp(path.join(root, "output", source)).extract({ left, top, width, height })
    .webp({ lossless: true, effort: 6 }).toFile(path.join(target, `${name}-v1.webp`));
  manifest[name] = { src: `/media/modules/${name}-v1.webp`, width, height };
}
await writeFile(path.join(root, "tablo/src/website/module-images.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Built ${Object.keys(manifest).length} native-resolution module screenshots.`);

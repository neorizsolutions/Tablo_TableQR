import { mkdir, writeFile } from "node:fs/promises";
import { loadEnv } from "vite";
const env = loadEnv("production", process.cwd(), "");
const siteUrl = process.env.VITE_PUBLIC_SITE_URL || env.VITE_PUBLIC_SITE_URL;
if (!siteUrl) {
  console.log("Website sitemap skipped: set VITE_PUBLIC_SITE_URL to your public website origin.");
  await writeFile("dist/robots.txt", "User-agent: *\nAllow: /\n");
} else {
  const origin = new URL(siteUrl).origin;
  if (!origin.startsWith("https://")) throw new Error("VITE_PUBLIC_SITE_URL must use HTTPS.");
  const paths = [
    "/",
    "/features",
    "/solutions",
    "/pricing",
    "/book-demo",
    "/contact",
    "/about",
    "/resources",
    "/customer-stories",
    "/privacy",
    "/terms",
    "/cancellation",
    ...["qr-ordering", "billing", "kitchen", "inventory", "reports", "staff"].map(
      (s) => `/features/${s}`,
    ),
    ...["cafes", "restaurants", "cloud-kitchens", "restaurant-chains"].map(
      (s) => `/solutions/${s}`,
    ),
    ...["launch-a-qr-menu", "prepare-for-busy-service", "understand-recipe-costs"].map(
      (s) => `/resources/${s}`,
    ),
  ];
  await mkdir("dist", { recursive: true });
  const escape = (value) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  await writeFile(
    "dist/sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<url><loc>${escape(origin + path)}</loc></url>`).join("")}</urlset>`,
  );
  await writeFile("dist/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
  console.log(`Generated website sitemap for ${origin}.`);
}

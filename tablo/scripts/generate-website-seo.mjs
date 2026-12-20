import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { build } from "esbuild";
import { loadEnv } from "vite";
const env = loadEnv("production", process.cwd(), "");
const origin = new URL(
  process.env.VITE_PUBLIC_SITE_URL ||
    env.VITE_PUBLIC_SITE_URL ||
    "https://tablopos.neorizsolutions.com",
).origin;
if (!origin.startsWith("https://")) throw new Error("Public site origin must use HTTPS.");
const modulePath = resolve(`.website-seo-${process.pid}.mjs`);
try {
  await build({
    entryPoints: ["src/website/seo.ts"],
    outfile: modulePath,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
  });
  const { websiteSeoPages, websiteStructuredData } = await import(pathToFileURL(modulePath));
  const base = await readFile("dist/index.html", "utf8");
  const escape = (value) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  for (const page of websiteSeoPages) {
    const url = origin + page.path;
    const html = base
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(page.title)}</title>`)
      .replace(
        /<meta\s+name="description"[\s\S]*?\/>/,
        `<meta name="description" content="${escape(page.description)}" />`,
      )
      .replace(
        "</head>",
        `<meta name="robots" content="index, follow" />
<link rel="canonical" href="${escape(url)}" data-website-seo="true" />
<meta property="og:type" content="website" /><meta property="og:site_name" content="Tablo" />
<meta property="og:title" content="${escape(page.title)}" /><meta property="og:description" content="${escape(page.description)}" />
<meta property="og:url" content="${escape(url)}" /><meta property="og:image" content="${origin}/brand/apple-touch-icon-v4.png" />
<meta name="twitter:card" content="summary" /><meta name="twitter:title" content="${escape(page.title)}" /><meta name="twitter:description" content="${escape(page.description)}" />
<script type="application/ld+json" data-website-seo="true">${JSON.stringify(websiteStructuredData(origin)).replaceAll("<", "\\u003c")}</script></head>`,
      );
    const dir = page.path === "/" ? "dist" : `dist${page.path}`;
    await mkdir(dir, { recursive: true });
    await writeFile(`${dir}/index.html`, html);
  }
  await writeFile(
    "dist/sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${websiteSeoPages.map((page) => `<url><loc>${escape(origin + page.path)}</loc></url>`).join("")}</urlset>`,
  );
  await writeFile("dist/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
  console.log(
    `Generated sitemap and metadata for ${websiteSeoPages.length} public pages at ${origin}.`,
  );
} finally {
  await unlink(modulePath).catch(() => {});
}

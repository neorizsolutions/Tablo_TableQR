import test, { after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, unlink, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act } from "react";
const window = new Window({ url: "http://localhost/" });
for (const key of ["window", "document", "navigator", "HTMLElement", "Event"])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: key === "window" ? window : window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, `.website-pricing-${process.pid}.mjs`);
const result = await build({
  stdin: {
    contents:
      'export {WebsitePricing} from "./src/website/website-pricing"; export {WebsiteHeader} from "./src/website/website-header"; export {publicPricingPlans,pricingFeatureGroups,normaliseWebsitePlans} from "./src/config/public-pricing";',
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  packages: "external",
  jsx: "automatic",
  loader: { ".css": "empty" },
  define: { "import.meta.env": "{}" },
});
await writeFile(file, result.outputFiles[0].contents);
const {
  WebsitePricing,
  WebsiteHeader,
  publicPricingPlans,
  pricingFeatureGroups,
  normaliseWebsitePlans,
} = await import(pathToFileURL(file));
after(async () => {
  await window.happyDOM.close();
  await unlink(file);
});
async function mount(t, Component, props = {}) {
  const el = document.createElement("div");
  document.body.append(el);
  const renderer = createRoot(el);
  t.after(async () => {
    await act(async () => renderer.unmount());
    el.remove();
  });
  await act(async () => renderer.render(React.createElement(Component, props)));
  return el;
}
const apiPlans = publicPricingPlans.map((p) => ({
  code: p.id,
  annualPriceInr: p.annualPriceInr,
  maxOutlets: p.maxOutlets,
  maxTables: p.maxTables,
  maxKitchenStations: p.maxKitchenStations,
  features: p.capabilities,
}));
test("reference plan capabilities match the actual seeded Basic Plus Premium sets", async () => {
  const source = await readFile(path.join(root, "../Tablo.Api/Constants/Capabilities.cs"), "utf8");
  const constants = Object.fromEntries(
    [...source.matchAll(/public const string (\w+) = "([^"]+)";/g)].map((m) => [m[1], m[2]]),
  );
  const keys = ["BasicDefaults", "PlusDefaults", "PremiumDefaults"];
  let previous = [];
  for (const [i, key] of keys.entries()) {
    const block = source
      .slice(source.indexOf(`string[] ${key}`))
      .split("};")[0]
      .split(").ToArray();")[0];
    const own = [...block.matchAll(/^\s+(\w+),?\s*$/gm)]
      .map((m) => constants[m[1]])
      .filter(Boolean);
    const expected = i === 0 ? own : [...previous, ...own];
    assert.deepEqual(publicPricingPlans[i].capabilities, expected);
    previous = expected;
  }
  assert.equal(pricingFeatureGroups.flatMap((g) => g.rows).length, new Set(previous).size);
});
test("current public catalogue overrides prices and capabilities without inheriting unavailable tools", () => {
  const value = structuredClone(apiPlans);
  value[1].annualPriceInr = 2599;
  value[1].features = ["standard_billing"];
  const plans = normaliseWebsitePlans(value);
  assert.equal(plans[1].annualPriceInr, 2599);
  assert.deepEqual(plans[1].capabilities, ["standard_billing"]);
  assert.deepEqual(normaliseWebsitePlans([]), []);
  assert.throws(() => normaliseWebsitePlans([{ ...value[0], annualPriceInr: -1 }]));
});
test("annual-only offers show approved prices, trial and no monthly toggle", async (t) => {
  globalThis.fetch = async () => ({ ok: true, json: async () => apiPlans });
  const el = await mount(t, WebsitePricing);
  assert.deepEqual(
    publicPricingPlans.map((p) => p.annualPriceInr),
    [2999, 4999, 7999],
  );
  assert.deepEqual(
    [...el.querySelectorAll(".pricing-amount")].map((n) => n.textContent.trim()),
    ["₹2,999 / year per outlet", "₹4,999 / year per outlet", "₹7,999 / year per outlet"],
  );
  assert.equal(el.querySelectorAll(".pricing-period button").length, 0);
  assert.doesNotMatch(el.textContent, /\uFFFD/);
  assert.match(el.textContent, /Paid annually/);
  assert.match(el.textContent, /Premium, free for your first month/);
  assert.match(el.textContent, /No payment details or automatic charges/);
});

test("comparison uses returned capabilities rather than plan column position", async (t) => {
  const value = structuredClone(apiPlans);
  value[1].features = value[1].features.filter((cap) => cap !== "parcel_counter");
  globalThis.fetch = async () => ({ ok: true, json: async () => value });
  const el = await mount(t, WebsitePricing);
  const row = [...el.querySelectorAll("tr")].find(
    (row) => row.querySelector("th")?.textContent === "Parcel counter",
  );
  assert.equal(row.querySelectorAll("td")[1].textContent, "Not included");
  assert.equal(row.querySelectorAll("td")[2].textContent, "Included");
  assert.match(el.textContent, /Swiggy\/Zomato automatic sync/);
  assert.match(el.textContent, /not currently offered/);
});
test("unavailable catalogue is labelled reference; an empty successful catalogue does not advertise fallback plans", async (t) => {
  globalThis.fetch = async () => {
    throw Error("offline");
  };
  const el = await mount(t, WebsitePricing, { compact: true });
  assert.match(el.textContent, /Reference yearly prices/);
  assert.equal(
    el.querySelector(".pricing-details-link").getAttribute("href"),
    "/pricing#plan-comparison",
  );
  globalThis.fetch = async () => ({ ok: true, json: async () => [] });
  const empty = await mount(t, WebsitePricing);
  assert.equal(empty.querySelectorAll(".pricing-plan").length, 0);
  assert.match(empty.textContent, /Plans are being updated/);
});
test("navigation separates POS, tools and outlet types; mobile menu and Escape work", async (t) => {
  const el = await mount(t, WebsiteHeader, {
    theme: "light",
    onThemeChange: () => {},
    page: "pricing",
  });
  assert.deepEqual(
    [...el.querySelectorAll(".platform-navigation>.platform-nav-group>summary")].map(
      (n) => n.textContent,
    ),
    ["POS", "More tools", "Outlet types", "Resources"],
  );
  const menu = el.querySelector('[aria-label="Open navigation"]');
  await act(async () => menu.click());
  assert.ok(el.querySelector('[aria-label="Mobile navigation"]'));
  await act(async () =>
    el
      .querySelector("header")
      .dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  assert.equal(el.querySelector('[aria-label="Mobile navigation"]'), null);
});

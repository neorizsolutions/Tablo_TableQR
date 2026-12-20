import test, { after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act, useState } from "react";
const window = new Window({ url: "http://localhost/" });
for (const key of ["window", "document", "navigator", "HTMLElement", "Event"])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: key === "window" ? window : window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, `.premium-trial-${process.pid}.mjs`);
const result = await build({
  stdin: {
    contents:
      'export {SubscriptionTrialNotice} from "./src/components/subscription-trial-notice"; export {BillingFields} from "./src/components/billing-settings"; export {sendWebsiteEnquiry} from "./src/website/website-enquiry";',
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  packages: "external",
  jsx: "automatic",
  loader: { ".jpg": "dataurl" },
});
await writeFile(file, result.outputFiles[0].contents);
const { SubscriptionTrialNotice, BillingFields, sendWebsiteEnquiry } = await import(
  pathToFileURL(file)
);
after(async () => {
  await window.happyDOM.close();
  await unlink(file);
});
async function mount(t, Component, props) {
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
const trial = { status: "Trial", endDateUtc: "2099-01-18T10:00:00Z" };
test("active trial shows its end date, free price and manual paid activation", async (t) => {
  const el = await mount(t, SubscriptionTrialNotice, { plan: trial });
  assert.match(el.textContent, /one-month Premium trial/);
  assert.match(el.textContent, /₹0/);
  assert.match(el.textContent, /18 Jan 2099/);
  assert.match(el.textContent, /no automatic charges/i);
  assert.equal(el.querySelector("a").getAttribute("href"), "/support");
});
test("expired trial describes read-only records and blocked operations", async (t) => {
  const el = await mount(t, SubscriptionTrialNotice, {
    plan: { ...trial, status: "Expired" },
    readOnly: true,
  });
  assert.match(el.textContent, /trial has ended/);
  assert.match(el.textContent, /View and export/);
  assert.match(el.textContent, /New operations require a paid plan/);
});
test("date boundary expires a trial screen without changing paid subscriptions", async (t) => {
  const expired = await mount(t, SubscriptionTrialNotice, {
    plan: { ...trial, endDateUtc: "2020-01-01T00:00:00Z" },
  });
  assert.match(expired.textContent, /trial has ended/);
  const paid = await mount(t, SubscriptionTrialNotice, { plan: { ...trial, status: "Active" } });
  assert.equal(paid.textContent, "");
});
test("GST presets preserve inclusive pricing and item overrides", async (t) => {
  let current;
  function Fields() {
    const [profile, set] = useState({
      mode: "Inclusive",
      rate: 5,
      itemRates: { existing: 12 },
      taxDisplay: "IntraState",
      paymentMethods: ["Cash"],
      billPrefix: "BILL",
    });
    current = profile;
    return React.createElement(BillingFields, {
      profile,
      menu: [],
      change: (change) => set({ ...profile, ...change }),
    });
  }
  const el = await mount(t, Fields, {});
  assert.match(el.textContent, /Hotel star ratings do not determine GST/);
  await act(async () =>
    [...el.querySelectorAll("button")].find((b) => b.textContent === "Use 18% GST").click(),
  );
  assert.equal(current.rate, 18);
  assert.equal(current.mode, "Inclusive");
  assert.deepEqual(current.itemRates, { existing: 12 });
});
test("trial enquiries identify intent without provisioning or payment requests", async () => {
  const form = new FormData();
  for (const [k, v] of Object.entries({
    name: "QA",
    restaurant: "QA Cafe",
    email: "qa@example.invalid",
    phone: "0000000000",
    city: "Test City",
    consent: "true",
    trial: "premium",
    message: "Please contact me",
  }))
    form.set(k, v);
  let payload;
  const reference = await sendWebsiteEnquiry(
    form,
    "demo",
    "https://example.invalid/api",
    async (url, options) => {
      assert.equal(url, "https://example.invalid/api/website/enquiries");
      payload = JSON.parse(options.body);
      return { ok: true, json: async () => ({ reference: "QA-ONLY" }) };
    },
  );
  assert.equal(reference, "QA-ONLY");
  assert.match(payload.message, /One-month Premium trial request/);
  assert.match(payload.message, /Please contact me/);
  assert.equal(payload.kind, "demo");
});

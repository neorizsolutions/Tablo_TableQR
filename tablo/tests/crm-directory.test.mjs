import test, { after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { apiFixturePlugin } from "./helpers/phase-7-api.mjs";
import { fixtureApi, calls, restaurantId, outletId, itemId } from "./fixtures/phase-7-modules.mjs";

const window = new Window({ url: "http://localhost" });
for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "Element", "Node", "NodeFilter", "Event", "CustomEvent", "MutationObserver", "ResizeObserver", "localStorage"])
  Object.defineProperty(globalThis, key, { configurable: true, value: key === "window" ? window : window[key] });
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const file = path.resolve(".crm-directory-" + process.pid + ".mjs");
const result = await build({ stdin: { contents: 'export {CrmLoyaltyManager} from "./src/components/crm-loyalty-manager";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", loader: { ".jpg": "dataurl" }, plugins: [apiFixturePlugin] });
await writeFile(file, result.outputFiles[0].text);
const { CrmLoyaltyManager } = await import(pathToFileURL(file));

after(async () => { await unlink(file); await window.happyDOM.close(); });

async function mount(t, Component, props, fail = false, api = fixtureApi) {
  globalThis.phase7Api = api;
  globalThis.phase7Fail = fail;
  calls.length = 0;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  const el = document.createElement("div"); document.body.append(el);
  const renderer = createRoot(el);
  await act(async () => renderer.render(React.createElement(QueryClientProvider, { client }, React.createElement(Component, props))));
  await act(async () => new Promise(resolve => setTimeout(resolve, 40)));
  t.after(async () => { await act(async () => renderer.unmount()); client.clear(); el.remove(); });
  return el;
}
const button = (el, text) => [...el.querySelectorAll("button")].find(node => node.textContent.includes(text));
async function fill(el, selector, value) {
  const target = el.querySelector(selector); assert.ok(target, selector);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(target, value);
  await act(async () => target.dispatchEvent(new window.Event("input", { bubbles: true })));
}


const customer = { id: itemId, restaurantId, phone: "9876543210", name: "QA Guest", tags: ["Regular"], loyaltyPointsBalance: 0, totalSpend: 0, totalVisits: 0, firstVisitUtc: "2026-12-15T10:00:00Z", lastVisitUtc: "2026-12-15T10:00:00Z" };
test("customer directory loads API profiles and blocks unsupported redemption", async t => {
 const api = async endpoint => endpoint.endsWith("/feedback") ? [] : endpoint.endsWith(`/customers/${itemId}`) ? {customer, ledger: []} : [customer];
 const el = await mount(t, CrmLoyaltyManager, {restaurantId}, false, api);
 assert.match(el.textContent, /QA Guest/);
 await act(async () => button(el, "QA Guest").click());
 await act(async () => new Promise(resolve => setTimeout(resolve, 40)));
 assert.match(el.textContent, /9876543210/);
 assert.equal(button(el, "Redemption unavailable").disabled, true);
 assert.doesNotMatch(el.textContent, /Worth .* off bill/);
});
test("empty directory shows empty state, while failed request shows retry", async t => {
 const el = await mount(t, CrmLoyaltyManager, {restaurantId}, false, async () => []);
 assert.doesNotMatch(el.textContent, /could not load/);
 assert.match(el.textContent, /No customers/);
});
test("customer API failure remains visible without sample profiles", async t => {
 const el = await mount(t, CrmLoyaltyManager, {restaurantId}, false, async endpoint => { if(endpoint.endsWith('/feedback')) return []; throw new Error('Unavailable'); });
 assert.match(el.textContent, /Customers could not load/);
 assert.ok(button(el, "Try again"));
 assert.doesNotMatch(el.textContent, /Rahul|Heritage/);
});

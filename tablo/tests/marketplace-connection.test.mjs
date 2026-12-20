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

const window = new Window({ url: "http://localhost" });
for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "MutationObserver", "ResizeObserver"])
  Object.defineProperty(globalThis, key, { configurable: true, value: key === "window" ? window : window[key] });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
const { createRoot } = await import("react-dom/client");
const file = path.resolve(`.marketplace-connection-${process.pid}.mjs`);
const result = await build({ stdin: { contents: 'export {MarketplaceAutomationManager} from "./src/components/marketplace-automation-manager"; export {ApiError} from "./src/services/apiClient";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", loader: { ".jpg": "dataurl" }, plugins: [apiFixturePlugin] });
await writeFile(file, result.outputFiles[0].text);
const { MarketplaceAutomationManager, ApiError } = await import(pathToFileURL(file));
after(async () => { await unlink(file); await window.happyDOM.close(); });
const restaurantId = "11111111-1111-4111-8111-111111111111";
const storesUrl = `/restaurants/${restaurantId}/marketplace/stores`;
const store = { id: "store", restaurantId, provider: "Swiggy", externalStoreId: "approved-store", storeStatus: "Paused", autoAccept: false };

async function mount(t, api) {
  const requests = [];
  globalThis.phase7Api = async (...args) => { requests.push(args); return api(...args); };
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retryDelay: 0 } } });
  const el = document.createElement("div"); document.body.append(el);
  const root = createRoot(el);
  await act(async () => { root.render(React.createElement(QueryClientProvider, { client }, React.createElement(MarketplaceAutomationManager, { restaurantId }))); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
  t.after(async () => { await act(async () => root.unmount()); client.clear(); el.remove(); });
  return { el, requests };
}
async function click(el, text) {
  const button = [...el.querySelectorAll("button")].find(node => node.textContent.includes(text));
  assert.ok(button, text);
  await act(async () => button.click());
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
}

test("missing marketplace API shows setup requirements without fake stores or repeated requests", async t => {
  const { el, requests } = await mount(t, async () => { throw new ApiError("missing", 404); });
  assert.match(el.textContent, /Marketplace setup required/);
  assert.match(el.textContent, /Approved POS integration access/);
  assert.doesNotMatch(el.textContent, /Connected stores could not load|Inbound Simulator|Auto-accept|Store Outlets/);
  assert.deepEqual(requests.map(([url]) => url), [storesUrl]);
  const manual = [...el.querySelectorAll("a")].find(a => a.textContent === "Open Parcel Counter");
  assert.ok(manual);
  assert.doesNotMatch(el.textContent, /Check connection again/);
});

for (const status of [401, 403]) test(`HTTP ${status} remains an access problem, not missing setup`, async t => {
  const { el, requests } = await mount(t, async () => { throw new ApiError("restricted", status); });
  assert.match(el.textContent, /Marketplace access unavailable/);
  assert.doesNotMatch(el.textContent, /Marketplace setup required|No marketplace stores connected/);
  assert.equal(requests.length, 1);
});

test("server failure is distinct from setup and empty states", async t => {
  const { el, requests } = await mount(t, async () => { throw new ApiError("server failure", 500); });
  assert.match(el.textContent, /Marketplace connection could not be checked/);
  assert.doesNotMatch(el.textContent, /Marketplace setup required|No marketplace stores connected/);
  assert.equal(requests.length, 3);
});

test("successful empty list is an honest disconnected state", async t => {
  const { el, requests } = await mount(t, async () => []);
  assert.match(el.textContent, /No marketplace stores connected/);
  assert.doesNotMatch(el.textContent, /could not be checked|Marketplace setup required/);
  assert.deepEqual(requests.map(([url]) => url), [storesUrl]);
});

test("retry recovers to real store data and fetches secondary tabs only when opened", async t => {
  let ready = false;
  const { el, requests } = await mount(t, async url => {
    if (!ready) throw new ApiError("temporary", 500);
    return url === storesUrl ? [store] : [];
  });
  ready = true;
  await click(el, "Check connection again");
  assert.match(el.textContent, /approved-store/);
  assert.doesNotMatch(el.textContent, /Marketplace setup required/);
  assert.equal(requests.length, 4);
  assert.ok(requests.every(([url]) => url === storesUrl));
  await click(el, "Item Mappings");
  assert.equal(requests.at(-1)[0], `/restaurants/${restaurantId}/marketplace/items`);
  await click(el, "Outbound Status Queue");
  assert.equal(requests.at(-1)[0], `/restaurants/${restaurantId}/marketplace/outbound-updates`);
  assert.ok(requests.every(([, options]) => !options?.method));
});

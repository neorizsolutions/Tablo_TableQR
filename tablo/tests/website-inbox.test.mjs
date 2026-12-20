import test, { after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

// Mock API only: no network, live enquiries or emails.
const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, `.tmp/website-inbox-${process.pid}.mjs`);
const result = await build({
  entryPoints: [path.join(root, "src/components/super-admin/website-enquiries.tsx")],
  bundle: true, write: false, format: "esm", platform: "node", packages: "external",
  alias: { "@": path.join(root, "src") }, jsx: "automatic",
  plugins: [{ name: "mock-enquiries", setup(build) {
    build.onResolve({ filter: /services\/website-enquiries$/ }, () => ({ path: "mock", namespace: "mock" }));
    build.onLoad({ filter: /.*/, namespace: "mock" }, () => ({ contents: `
      export const getWebsiteEnquiries = (...args) => globalThis.inboxApi.get(...args);
      export const updateWebsiteEnquiryStatus = (...args) => globalThis.inboxApi.update(...args);
      export const retryWebsiteEnquiryEmail = (...args) => globalThis.inboxApi.retry(...args);` }));
  } }],
});
await writeFile(file, result.outputFiles[0].contents);
const { WebsiteEnquiriesPane } = await import(pathToFileURL(file));
const window = new Window();
for (const key of ["window", "document", "navigator", "HTMLElement", "Event"])
  Object.defineProperty(globalThis, key, { configurable: true, value: key === "window" ? window : window[key] });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
after(async () => { await window.happyDOM.close(); await unlink(file); });
const base = { items: [], total: 0, newCount: 0, page: 1, pageSize: 50, emailConfigured: false, notificationEmail: "info@neorizsolutions.com", emailMode: "Email" };
async function mount(api) {
  globalThis.inboxApi = api;
  const container = document.createElement("div"); document.body.append(container);
  const renderer = createRoot(container);
  await act(async () => renderer.render(React.createElement(WebsiteEnquiriesPane)));
  return { container, cleanup: async () => { await act(async () => renderer.unmount()); container.remove(); } };
}
test("empty inbox reports configuration without invented enquiry rows", async () => {
  const view = await mount({ get: async () => base });
  assert.match(view.container.textContent, /No enquiries match/);
  assert.match(view.container.textContent, /Email delivery is not configured/);
  assert.equal(view.container.querySelectorAll("li").length, 0); await view.cleanup();
});
test("API failures show an error without sample data", async () => {
  const view = await mount({ get: async () => { throw new Error("API unavailable"); } });
  assert.equal(view.container.querySelector('[role="alert"]').textContent.trim(), "API unavailable");
  assert.equal(view.container.querySelectorAll("li").length, 0); await view.cleanup();
});
test("inbox escapes messages and updates status and notification queue", async () => {
  const item = { id: "test-id", name: "Owner", restaurant: "Cafe", email: "owner@example.com", phone: "+919000000000", city: "Kochi", plan: "", message: "<script>unsafe()</script>", kind: "contact", status: "New", emailStatus: "Failed", emailAttempts: 5, emailLastError: "", createdAtUtc: "2026-12-14T00:00:00Z" };
  const calls = [];
  const view = await mount({
    get: async () => ({ ...base, items: [item], total: 1, newCount: 1, emailConfigured: true }),
    update: async (id, status) => { calls.push([id, status]); item.status = status; },
    retry: async (id) => { calls.push([id, "retry"]); item.emailStatus = "Pending"; },
  });
  assert.equal(view.container.querySelector("script"), null);
  assert.match(view.container.textContent, /<script>unsafe/);
  const select = view.container.querySelector('[aria-label="Update enquiry status"]');
  await act(async () => { select.value = "Contacted"; select.dispatchEvent(new window.Event("change", { bubbles: true })); });
  const retry = [...view.container.querySelectorAll("button")].find(button => /Retry email/.test(button.textContent));
  assert.ok(retry); await act(async () => retry.click());
  assert.deepEqual(calls, [["test-id", "Contacted"], ["test-id", "retry"]]);
  assert.match(view.container.textContent, /notification queued/); await view.cleanup();
});

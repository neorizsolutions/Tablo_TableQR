import test, { after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const window = new Window();
for (const key of ["window", "document", "navigator", "HTMLElement", "Event"])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: key === "window" ? window : window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, ".cancellation-test-" + process.pid + ".mjs");
const result = await build({
  stdin: {
    contents:
      'export {CustomerCancellation,CancellationQueue,CancellationHistory} from "./src/components/cancellation-review";',
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  packages: "external",
  jsx: "automatic",
  plugins: [
    {
      name: "mock",
      setup(build) {
        build.onResolve({ filter: /apiClient$/ }, () => ({ path: "mock", namespace: "mock" }));
        build.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: "export const apiClient=(...args)=>globalThis.cancelApi(...args)",
        }));
      },
    },
  ],
});
await writeFile(file, result.outputFiles[0].contents);
const { CustomerCancellation, CancellationQueue, CancellationHistory } = await import(
  pathToFileURL(file)
);
after(async () => {
  await window.happyDOM.close();
  await unlink(file);
});
async function mount(t, component, props) {
  const client = new QueryClient();
  const el = document.createElement("div");
  document.body.append(el);
  const renderer = createRoot(el);
  t.after(async () => {
    await act(async () => renderer.unmount());
    client.clear();
    el.remove();
  });
  await act(async () =>
    renderer.render(
      React.createElement(QueryClientProvider, { client }, React.createElement(component, props)),
    ),
  );
  return el;
}

const order = {
  id: "o1",
  order_number: 7,
  table_number: 4,
  status: "accepted",
  cancellationReview: true,
  updated_at: "2026-12-14T05:00:00Z",
};
const pending = {
  ...order,
  cancellationRequestId: "request1",
  customerCancellation: true,
  cancellationReason: "Duplicate",
};
async function enter(input, text) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(
      input,
      text,
    );
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
test("legacy, cooking and completed orders cannot be requested by customers", async (t) => {
  for (const item of [
    { ...order, cancellationReview: null },
    ...["preparing", "ready", "served", "cancelled"].map((status) => ({ ...order, status })),
  ]) {
    const el = await mount(t, CustomerCancellation, { order: item });
    assert.equal(el.textContent, "");
  }
});
test("request needs a specific reason and sends the order shown", async (t) => {
  const sent = [];
  const el = await mount(t, CustomerCancellation, {
    order,
    request: async (...args) => sent.push(args),
  });
  const button = el.querySelector("button");
  assert.ok(button.disabled);
  await enter(el.querySelector("input"), " Duplicate ");
  await act(async () => button.click());
  assert.deepEqual(sent, [[order, "Duplicate"]]);
});
test("pending and declined requests cannot be repeated by the party", async (t) => {
  const waiting = await mount(t, CustomerCancellation, { order: pending });
  assert.match(waiting.textContent, /remains on the bill/);
  assert.equal(waiting.querySelector("button"), null);
  const closed = await mount(t, CustomerCancellation, {
    order: { ...order, customerCancellation: false },
  });
  assert.match(closed.textContent, /declined/);
  assert.equal(closed.querySelector("button"), null);
});
test("floor staff can see the pause but only managers have decision buttons", async (t) => {
  const props = { orders: [pending], restaurantId: "cafe", manager: false };
  const floor = await mount(t, CancellationQueue, props);
  assert.match(floor.textContent, /Duplicate/);
  assert.equal(floor.querySelector("button"), null);
  const calls = [];
  globalThis.cancelApi = async (url, request) =>
    calls.push({ url, body: JSON.parse(request.body) });
  const admin = await mount(t, CancellationQueue, { ...props, manager: true });
  assert.ok(admin.querySelector("button").disabled);
  await act(async () => {
    const select = admin.querySelector("select");
    select.value = "KitchenWaste";
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  await act(async () => admin.querySelector("button").click());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.cancellationOutcome, "KitchenWaste");
  assert.equal(calls[0].url, "/orders/o1/status");
  assert.equal(calls[0].body.status, "Cancelled");
  assert.equal(calls[0].body.cancellationRequestId, "request1");
  assert.equal(calls[0].body.expectedUpdatedAtUtc, order.updated_at);
});
test("not cooked approval sends the explicit outcome", async (t) => {
  const calls = [];
  globalThis.cancelApi = async (_, request) => calls.push(JSON.parse(request.body));
  const admin = await mount(t, CancellationQueue, { orders: [pending], restaurantId: "cafe", manager: true });
  await act(async () => {
    const select = admin.querySelector("select");
    select.value = "NotCooked";
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  await act(async () => admin.querySelector("button").click());
  assert.equal(calls[0].cancellationOutcome, "NotCooked");
  assert.equal(calls[0].status, "Cancelled");
});

test("declining requires a reason and keeps the original request identity", async (t) => {
  const calls = [];
  globalThis.cancelApi = async (_, request) => calls.push(JSON.parse(request.body));
  const admin = await mount(t, CancellationQueue, {
    orders: [pending],
    restaurantId: "cafe",
    manager: true,
  });
  await act(async () => admin.querySelectorAll("button")[1].click());
  assert.ok(admin.querySelector("button").disabled);
  await enter(admin.querySelector("input"), "Confirmed");
  await act(async () => admin.querySelector("button").click());
  assert.equal(calls[0].status, "DeclineCancellation");
  assert.equal(calls[0].exceptionReason, "Confirmed");
  assert.equal(calls[0].cancellationRequestId, "request1");
});
test("history loads monthly totals and escaped reasons only when opened", async (t) => {
  const calls = [];
  globalThis.cancelApi = async (url) => {
    calls.push(url);
    return {
      total: 1,
      portions: 0,
      waste: 0,
      rejected: 0,
      cancelled: 1,
      rows: [
        {
          id: "a",
          at: order.updated_at,
          action: "Cancelled",
          orderNumber: 7,
          reason: "<b>Duplicate</b>",
        },
      ],
    };
  };
  const el = await mount(t, CancellationHistory, { restaurantId: "cafe" });
  assert.equal(calls.length, 0);
  await act(async () => {
    const panel = el.querySelector("details");
    panel.open = true;
    panel.dispatchEvent(new window.Event("toggle"));
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 25)));
  assert.ok(calls[0].startsWith("/restaurants/cafe/cancellations/history?month="));
  assert.match(el.textContent, /1 whole order cancelled/);
  assert.equal(el.querySelector("b"), null);
});

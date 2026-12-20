import test, { after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const window = new Window({ url: "http://localhost/admin?tab=crm" });
for (const key of ["window", "document", "navigator", "HTMLElement", "Event", "localStorage"])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: key === "window" ? window : window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, `.visit-rewards-${process.pid}.mjs`);
const bundle = await build({
  stdin: {
    contents: 'export {VisitRewards} from "./src/components/visit-rewards";',
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  packages: "external",
  jsx: "automatic",
  define: { "import.meta.env": "{}" },
});
await writeFile(file, bundle.outputFiles[0].contents);
const { VisitRewards } = await import(pathToFileURL(file));
after(async () => {
  await window.happyDOM.close();
  await unlink(file);
});
const customer = {
  id: "guest",
  name: "QA Guest",
  phone: "9876543210",
  consentGiven: true,
  visits: 4,
  stamps: 4,
};
const workspace = () => ({
  program: { enabled: true, menuItemId: "tea", requiredStamps: 5 },
  menu: [{ id: "tea", name: "Tea" }],
  customers: [customer],
  rewards: [],
  totalRecordedRewardCost: 0,
  incompleteCosts: 0,
});
let calls = [];
function server(data, fail = false) {
  calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: options?.body && JSON.parse(options.body), method: options?.method });
    if (fail)
      return new Response(JSON.stringify({ message: "Rewards temporarily unavailable" }), {
        status: 503,
      });
    const response = url.endsWith("/bills")
      ? [
          {
            id: "paid",
            billNumber: "BILL-1",
            settledAtUtc: "2026-12-18T10:00:00Z",
            tableNumberSnapshot: 1,
            totalAmount: 100,
          },
        ]
      : options?.method === "POST"
        ? { alreadyVerified: false }
        : data;
    return new Response(JSON.stringify(response), { status: 200 });
  };
}
async function mount(t) {
  const el = document.createElement("div");
  document.body.append(el);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  const renderer = createRoot(el);
  t.after(async () => {
    await act(async () => renderer.unmount());
    client.clear();
    el.remove();
  });
  await act(async () => {
    renderer.render(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(VisitRewards, { restaurantId: "tenant" }),
      ),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  return el;
}
async function select(el, name, value) {
  await act(async () => {
    const input = el.querySelector(`[aria-label="${name}"]`);
    input.value = value;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const button = (el, name) => [...el.querySelectorAll("button")].find((b) => b.textContent === name);

test("registration requires explicit consent and earning is not automatic", async (t) => {
  server(workspace());
  const el = await mount(t);
  assert.equal(el.querySelector('form input[type="checkbox"]').checked, false);
  assert.equal(button(el, "Register customer").disabled, true);
  assert.equal(button(el, "Verify & add stamp").disabled, true);
  assert.match(el.textContent, /Five verified visits earn one free item/);
  assert.match(el.textContent, /Marketing consent is separate/);
  assert.equal(calls.filter((c) => c.method === "POST").length, 0);
});

test("verified visit submits customer and paid bill only after staff confirmation", async (t) => {
  server(workspace());
  const el = await mount(t);
  await select(el, "Reward customer", "guest");
  await select(el, "Paid visit bill", "paid");
  assert.equal(button(el, "Verify & add stamp").disabled, true);
  const confirmation = [...el.querySelectorAll('input[type="checkbox"]')].find((input) =>
    input.closest("label").textContent.includes("was present"),
  );
  await act(async () => confirmation.click());
  assert.equal(button(el, "Verify & add stamp").disabled, false);
  await act(async () => button(el, "Verify & add stamp").click());
  const submitted = calls.find((c) => c.url.endsWith("/visits"));
  assert.deepEqual(submitted.body, { customerId: "guest", billId: "paid", confirmedPresent: true });
  assert.match(el.textContent, /Visit verified. One stamp added/);
});

test("errors fail closed rather than showing usable rewards or empty success", async (t) => {
  server(workspace(), true);
  const el = await mount(t);
  assert.match(el.textContent, /Visit rewards could not load/);
  assert.equal(button(el, "Verify & add stamp"), undefined);
  assert.equal(button(el, "Apply free item once"), undefined);
});

test("four stamps, pending reward cost and recorded promotional cost are distinct", async (t) => {
  const data = workspace();
  data.totalRecordedRewardCost = 7.5;
  data.rewards = [
    {
      id: "reward",
      customerId: "guest",
      menuItemId: "tea",
      itemName: "Tea",
      createdAtUtc: "2026-12-18T10:00:00Z",
      redemptionBillId: "bill",
      state: "Applied - pending settlement",
      rewardCost: null,
      costComplete: null,
    },
  ];
  server(data);
  const el = await mount(t);
  await select(el, "Reward customer", "guest");
  assert.ok(el.querySelector('[aria-label="4 of 5 stamps"]'));
  assert.match(el.textContent, /₹7.5/);
  assert.match(el.textContent, /Cost pending settlement/);
  assert.match(el.textContent, /not an additional expense or waste entry/);
});

test("redemption reviews the current bill, offers only matching items and submits one operation", async (t) => {
  const data = workspace();
  data.rewards = [
    {
      id: "reward",
      customerId: "guest",
      menuItemId: "tea",
      itemName: "Tea",
      createdAtUtc: "2026-12-17T10:00:00Z",
      state: "Available",
      rewardCost: null,
    },
  ];
  calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, method: options?.method, body: options?.body && JSON.parse(options.body) });
    const value = url.endsWith("/bills")
      ? [{ id: "open", billNumber: "BILL-2", tableNumberSnapshot: 1 }]
      : url.endsWith("/bills/open")
        ? {
            id: "open",
            revision: "reviewed-revision",
            canSettle: true,
            totalAmount: 42,
            orders: [
              {
                status: "Served",
                items: [
                  { id: "tea-line", menuItemId: "tea", name: "Tea", quantity: 1, unitPrice: 20 },
                  {
                    id: "other-line",
                    menuItemId: "coffee",
                    name: "Coffee",
                    quantity: 1,
                    unitPrice: 20,
                  },
                ],
              },
            ],
          }
        : options?.method === "POST"
          ? { alreadyApplied: false }
          : data;
    return new Response(JSON.stringify(value), { status: 200 });
  };
  const el = await mount(t);
  await select(el, "Reward customer", "guest");
  await select(el, "Available visit reward", "reward");
  await select(el, "Reward redemption bill", "open");
  await act(async () => button(el, "Review bill for reward").click());
  assert.match(el.textContent, /Current payable: ₹42/);
  const lines = el.querySelector('[aria-label="Reward item on bill"]');
  assert.equal(lines.querySelectorAll("option").length, 2);
  assert.doesNotMatch(lines.textContent, /Coffee/);
  assert.equal(button(el, "Apply free item once").disabled, true);
  await select(el, "Reward item on bill", "tea-line");
  await act(async () => button(el, "Apply free item once").click());
  const redemptions = calls.filter((c) => c.url.endsWith("/reward/redeem"));
  assert.equal(redemptions.length, 1);
  assert.equal(redemptions[0].body.billId, "open");
  assert.equal(redemptions[0].body.orderItemId, "tea-line");
  assert.equal(redemptions[0].body.expectedRevision, "reviewed-revision");
  assert.match(redemptions[0].body.operationId, /^[a-f0-9-]{36}$/);
  assert.match(el.textContent, /Recipe stock and promotional cost are recorded at settlement/);
});

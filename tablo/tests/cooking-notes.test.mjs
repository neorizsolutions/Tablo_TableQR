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
const file = path.join(root, ".cooking-note-test-" + process.pid + ".mjs");
const result = await build({
  stdin: {
    contents:
      'export { CookingNoteField } from "./src/components/cooking-note";export {useCart} from "./src/hooks/use-cart"; export * from "./src/lib/cooking-notes"; export { getActiveOrders } from "./src/services/api";',

    resolveDir: root,
  },
  alias: { "@": path.join(root, "src") },
  loader: { ".jpg": "empty" },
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
          contents:
            "export const API_BASE_URL=''; export const apiClient=(url)=>globalThis.notesApi(url)",
        }));
      },
    },
  ],
});
await writeFile(file, result.outputFiles[0].contents);
const { CookingNoteField, useCart, staffLineKey, editNote, getActiveOrders } = await import(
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

test("the shared spice buttons preserve custom requests and replace the previous spice level", async (t) => {
  function Note() {
    const [value, change] = React.useState("No onions");
    return React.createElement(CookingNoteField, { value, change });
  }
  const el = await mount(t, Note, {});
  const field = el.querySelector("input");
  const choose = async (level) =>
    act(async () =>
      [...el.querySelectorAll("button")].find((b) => b.textContent === level).click(),
    );
  await choose("Slightly spicy");
  assert.equal(field.value, "Slightly spicy, No onions");
  await choose("Spicy");
  assert.equal(field.value, "Spicy, No onions");
  await choose("Spicy");
  assert.equal(field.value, "No onions");
  assert.equal(field.maxLength, 200);
});
test("QR cart can split one portion, keep modifiers and merge matching notes without changing price", async (t) => {
  let cart;
  function Cart() {
    cart = useCart();
    return null;
  }
  await mount(t, Cart, {});
  const item = { id: "a", name: "Curry", price: 120 };
  const mods = [{ modifierGroupId: "sides", modifierOptionId: "rice", priceDelta: 15 }];
  await act(async () => cart.addOrUpdateItem(item, 3, mods, "Mild"));
  await act(async () => cart.updateNote(cart.cart[0].lineId, "Extra spicy", true));
  assert.deepEqual(
    cart.cart.map((l) => [l.qty, l.specialInstructions]),
    [
      [2, "Mild"],
      [1, "Extra spicy"],
    ],
  );
  assert.equal(cart.cartTotal, 405);
  await act(async () => cart.updateNote(cart.cart[1].lineId, "Mild", false));
  assert.equal(cart.cart.length, 1);
  assert.equal(cart.cart[0].qty, 3);
  await act(async () => cart.updateNote(cart.cart[0].lineId, "", false));
  assert.equal(cart.cart[0].specialInstructions, undefined);
  assert.equal(cart.cartTotal, 405);
});
test("quick add never inherits a cooking request", async (t) => {
  let cart;
  function Cart() {
    cart = useCart();
    return null;
  }
  await mount(t, Cart, {});
  const item = { id: "a", name: "Soup", price: 90 };
  await act(async () => cart.addOrUpdateItem(item, 1, [], "Spicy"));
  await act(async () => cart.updateQty(item, 1));
  assert.deepEqual(
    cart.cart.map((l) => l.specialInstructions),
    ["Spicy", undefined],
  );
  await act(async () => cart.updateQty(item, -1));
  assert.equal(cart.cart[0].specialInstructions, "Spicy");
});
test("staff portions retain course, held status and packing and stay distinct from a quick add", () => {
  const line = {
    menuItemId: "a",
    lineId: "first",
    quantity: 2,
    courseName: "Mains",
    releaseState: "Held",
    packingIntent: "Takeaway",
    price: 95,
    specialInstructions: "Mild",
  };
  const edited = editNote(
    [line],
    "first",
    "Spicy",
    true,
    (l) => l.quantity,
    (l, quantity) => ({ ...l, quantity }),
    staffLineKey,
    "second",
  );
  assert.deepEqual(edited, [
    { ...line, quantity: 1 },
    { ...line, quantity: 1, lineId: "second", specialInstructions: "Spicy" },
  ]);
  assert.notEqual(staffLineKey(edited[0]), staffLineKey(edited[1]));
  for (const diff of [
    { releaseState: "Fired" },
    { packingIntent: "DineIn" },
    { courseName: "Starter" },
    { specialInstructions: undefined },
  ]) {
    assert.notEqual(staffLineKey(line), staffLineKey({ ...line, ...diff }));
  }
});
test("active kitchen order mapping retains each cooking request", async () => {
  globalThis.notesApi = async () => [
    {
      id: "o",
      status: "Preparing",
      items: ["Mild", "Spicy"].map((specialInstructions, id) => ({
        id,
        menuItemId: "dish",
        specialInstructions,
      })),
    },
  ];
  const [order] = await getActiveOrders("cafe");
  assert.deepEqual(
    order.items.map((i) => i.special_instructions),
    ["Mild", "Spicy"],
  );
});

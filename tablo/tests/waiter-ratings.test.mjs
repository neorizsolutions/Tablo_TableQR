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
const file = path.join(root, ".rating-test-" + process.pid + ".mjs");
const result = await build({
  stdin: {
    contents:
      'export {WaiterFeedback} from "./src/components/waiter-feedback";export {WaiterPerformance} from "./src/components/waiter-performance";',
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
          contents: "export const apiClient=(url)=>globalThis.ratingApi(url)",
        }));
      },
    },
  ],
});
await writeFile(file, result.outputFiles[0].contents);
const { WaiterFeedback, WaiterPerformance } = await import(pathToFileURL(file));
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
const prompt = {
  orderId: "a",
  orderNumber: 32,
  waiterName: "Maya",
  assignedAtUtc: "2026-12-14T11:00:00Z",
  rated: false,
};
test("no rating controls for legacy orders or previously rated parties", async (t) => {
  const legacy = await mount(t, WaiterFeedback, {});
  assert.equal(legacy.textContent, "");
  const rated = await mount(t, WaiterFeedback, { prompts: [{ ...prompt, rated: true }] });
  assert.equal(rated.querySelector("form"), null);
  assert.match(rated.textContent, /Thank you/);
});
test("party can choose stars, retry a failed submission and see confirmation", async (t) => {
  const calls = [];
  const el = await mount(t, WaiterFeedback, {
    prompts: [prompt],
    rate: async (...args) => {
      calls.push(args);
      if (calls.length === 1) throw new Error("Try again");
    },
  });
  assert.match(el.textContent, /Maya/);
  assert.equal(el.querySelectorAll("input").length, 5);
  assert.equal(el.querySelector("button"), null);
  await act(async () => el.querySelector('[aria-label="4 stars"]').click());
  const note = el.querySelector("textarea");
  Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set.call(
    note,
    "  Helpful  ",
  );
  await act(async () => note.dispatchEvent(new window.Event("input", { bubbles: true })));
  const submit = () =>
    act(async () => {
      el.querySelector("form").dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
    });
  await submit();
  assert.match(el.textContent, /Try again/);
  await submit();
  assert.deepEqual(calls[1], [prompt, 4, "Helpful"]);
  assert.match(el.textContent, /Thank you/);
  assert.equal(el.querySelector("button"), null);
});
test("staff report requests the signed-in restaurant and renders shared leaders and comments as text", async (t) => {
  const calls = [];
  globalThis.ratingApi = async (url) => {
    calls.push(url);
    return {
      minimumRatings: 3,
      rows: ["Maya", "Alex"].map((name) => ({
        id: name,
        name,
        leader: true,
        average: 4,
        count: 3,
        fiveStars: 1,
      })),
      comments: [
        {
          waiterName: "Alex",
          comment: "<b>Great</b>",
          stars: 5,
          orderId: "a",
          ratedAtUtc: prompt.assignedAtUtc,
        },
      ],
    };
  };
  const el = await mount(t, WaiterPerformance, { restaurantId: "cafe" });
  assert.equal(calls.length, 0);
  await act(async () => {
    const panel = el.querySelector("details");
    panel.open = true;
    panel.dispatchEvent(new window.Event("toggle"));
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 25)));
  assert.match(calls[0], /restaurants\/cafe\/waiter-performance/);
  assert.match(el.textContent, /Maya, Alex/);
  assert.match(el.textContent, /4.00/);
  assert.match(el.textContent, /<b>Great/);
  assert.equal(el.querySelector("b"), null);
});

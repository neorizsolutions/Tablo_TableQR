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
const file = path.join(root, ".onboarding-test-" + process.pid + ".mjs");
const result = await build({
  entryPoints: [path.join(root, "src/components/restaurant-onboarding.tsx")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  packages: "external",
  alias: { "@": path.join(root, "src") },
  jsx: "automatic",
  loader: { ".css": "empty" },
  plugins: [
    {
      name: "fixtures",
      setup(build) {
        build.onResolve({ filter: /use-auth$|apiClient$|react-router$|mock-data$/ }, () => ({
          path: "fixture",
          namespace: "fixture",
        }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: `
      export const useAuth=()=>globalThis.fixture;
      export const Link="a";
      export const useLocation=()=>globalThis.fixture.path;
      export const formatINR=String;
      export const apiClient=(...args)=>globalThis.fixture.api(...args);
    `,
        }));
      },
    },
  ],
});
await writeFile(file, result.outputFiles[0].contents);
const { RestaurantGate } = await import(pathToFileURL(file));
after(async () => {
  await window.happyDOM.close();
  await unlink(file);
});
async function mount(t, options = {}) {
  const calls = [];
  const fixture = (globalThis.fixture = {
    path: options.path ?? "/admin",
    user: {
      role: options.role ?? "Admin",
      restaurantId: "test",
      onboardingPending: options.pending,
    },
    finishSetup: (name) => {
      fixture.finished = name;
    },
    api: async (url, request) => {
      calls.push({ url, request });
      return {
        pending: !request && !options.completed,
        name: "Test Cafe",
        email: "test@example.org",
      };
    },
  });
  const client = new QueryClient();
  const element = document.createElement("div");
  document.body.append(element);
  const renderer = createRoot(element);
  t.after(async () => {
    await act(async () => renderer.unmount());
    client.clear();
    element.remove();
  });
  await act(async () =>
    renderer.render(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(RestaurantGate, null, "Workspace"),
      ),
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  return { calls, element, fixture };
}
test("pending administrators cannot open the root workspace before setup", async (t) => {
  const { element, calls } = await mount(t, { pending: true, path: "/" });
  assert.doesNotMatch(element.textContent, /Workspace/);
  assert.equal(calls.length, 1);
});
test("legacy staff sessions render directly without setup requests", async (t) => {
  const { element, calls } = await mount(t);
  assert.equal(element.textContent, "Workspace");
  assert.equal(calls.length, 0);
});
test("customer pages stay public for pending sessions", async (t) => {
  const { element, calls } = await mount(t, { pending: true, path: "/t/example" });
  assert.equal(element.textContent, "Workspace");
  assert.equal(calls.length, 0);
});
test("pending staff cannot enter a direct module link", async (t) => {
  const { element } = await mount(t, { pending: true, role: "Waiter", path: "/staff" });
  assert.match(element.textContent, /administrator needs/);
  assert.doesNotMatch(element.textContent, /Workspace/);
});
test("stale pending claim checks saved completion", async (t) => {
  const { fixture } = await mount(t, { pending: true, completed: true });
  assert.equal(fixture.finished, "Test Cafe");
});
test("new admin can review, go back and finish once", async (t) => {
  const { element, calls, fixture } = await mount(t, { pending: true, path: "/auth" });
  assert.match(element.textContent, /Set up your restaurant/);
  const inputs = element.querySelectorAll("input");
  const enter = async (input, value) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(
        input,
        value,
      );
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
  await enter(inputs[1], "Market Road");
  await enter(inputs[2], "9876543210");
  const submit = async () =>
    act(async () => {
      element
        .querySelector("form")
        .dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    });
  await submit();
  assert.match(element.textContent, /Configure billing/);
  await submit();
  assert.match(element.textContent, /Review your settings/);
  await act(async () =>
    [...element.querySelectorAll("button")].find((b) => b.textContent === "Back").click(),
  );
  await submit();
  const toggle = element.querySelector('input[type="checkbox"]');
  assert.equal(toggle.checked, false);
  await act(async () => toggle.click());
  assert.equal(calls.length, 1);
  await submit();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].request.method, "POST");
  const body = JSON.parse(calls[1].request.body);
  assert.equal(body.waiterAssignmentsEnabled, true);
  assert.equal(body.cancellationReviewEnabled, false);
  assert.equal(body.address, "Market Road");
  assert.equal(body.billing.billPrefix, "BILL");
  assert.equal(fixture.finished, "Test Cafe");
});

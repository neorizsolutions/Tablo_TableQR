import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, unlink, access } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

// In-memory component tests, not a browser/layout emulator. All API responses
// are mocked; no enquiries or restaurant operations leave this process.
const root = path.resolve(import.meta.dirname, "..");
await mkdir(path.join(root, ".tmp"), { recursive: true });
const bundle = path.join(root, `.tmp/website-interactions-${process.pid}.mjs`);
const result = await build({
  stdin: {
    contents:
      'export { EnquiryForm, EnquirySection } from "./src/website/website.tsx"; export { AdminDashboardHero } from "./src/website/admin-hero.tsx"; export { ProductWalkthroughs } from "./src/website/website-onboarding.tsx"; export { sendWebsiteEnquiry } from "./src/website/website-enquiry.ts";',
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  packages: "external",
  alias: { "@": path.join(root, "src") },
  loader: { ".css": "empty" },
  jsx: "automatic",
  define: { "import.meta.env": "{}" },
  logLevel: "silent",
});
await writeFile(bundle, result.outputFiles[0].contents);
const { EnquiryForm, EnquirySection, AdminDashboardHero, ProductWalkthroughs, sendWebsiteEnquiry } =
  await import(pathToFileURL(bundle));
const window = new Window({ url: "http://localhost:5174/" });
for (const key of [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "HTMLFormElement",
  "FormData",
  "Event",
  "KeyboardEvent",
])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    writable: true,
    value: key === "window" ? window : window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.fetch = async () => {
  throw new Error("Unexpected network request in isolated test");
};
after(async () => {
  await window.happyDOM.close();
  await unlink(bundle);
});

async function mount(Component, props = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const renderer = createRoot(container);
  await act(async () => renderer.render(React.createElement(Component, props)));
  return {
    container,
    cleanup: async () => {
      await act(async () => renderer.unmount());
      container.remove();
    },
  };
}
function validForm(container) {
  const values = {
    name: " Test Owner ",
    restaurant: " Test Cafe ",
    email: "owner@example.com",
    phone: "+91 9000000000",
    city: " Kochi ",
  };
  for (const [name, value] of Object.entries(values))
    container.querySelector(`[name="${name}"]`).value = value;
  container.querySelector('[name="consent"]').checked = true;
  return container.querySelector("form");
}
async function click(element) {
  assert.ok(element);
  await act(async () => element.click());
}
const button = (container, label) => container.querySelector(`button[aria-label="${label}"]`);
function data() {
  const value = new FormData();
  for (const [name, text] of Object.entries({
    name: " Owner ",
    restaurant: " Cafe ",
    email: "owner@example.com",
    phone: "9000000000",
    city: " Kochi ",
    consent: "true",
  }))
    value.set(name, text);
  return value;
}

test("demo and contact share the same layout and base fields", async () => {
  let demoLayout, demoForm, demoCopy, demoFields;
  const demo = await mount(EnquirySection);
  try {
    demoLayout = demo.container.firstElementChild.className;
    demoForm = demo.container.querySelector("form").className;
    demoCopy = demo.container.querySelector(".website-enquiry-copy").textContent;
    demoFields = [...demo.container.querySelectorAll(".web-form-grid input")].map(
      (input) => input.name,
    );
    assert.equal(demo.container.querySelector("select"), null);
    assert.equal(demo.container.querySelector("textarea"), null);
    assert.equal(
      demo.container.querySelector('button[type="submit"]').textContent.trim(),
      "Request my free trial",
    );
  } finally {
    await demo.cleanup();
  }
  const contact = await mount(EnquirySection, { contact: true });
  try {
    assert.equal(contact.container.firstElementChild.className, demoLayout);
    assert.equal(contact.container.querySelector("form").className, demoForm);
    assert.match(demoCopy, /one-month free trial/);
    assert.match(contact.container.querySelector(".website-enquiry-copy").textContent, /talk about your restaurant/);
    assert.deepEqual(
      [...contact.container.querySelectorAll(".web-form-grid input")].map((input) => input.name),
      demoFields,
    );
    assert.equal(contact.container.querySelector("textarea").required, true);
    assert.equal(contact.container.querySelector("select"), null);
    assert.equal(
      contact.container.querySelector('button[type="submit"]').textContent.trim(),
      "Send enquiry",
    );
  } finally {
    await contact.cleanup();
  }
});

test("contact requires a message and submits the contact purpose", async () => {
  const view = await mount(EnquiryForm, { contact: true });
  try {
    let calls = 0,
      payload;
    globalThis.fetch = async (_url, options) => {
      calls++;
      payload = JSON.parse(options.body);
      return Response.json({ reference: "contact-reference" }, { status: 201 });
    };
    const form = validForm(view.container);
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    assert.equal(calls, 0);
    form.querySelector("textarea").value = " Please explain the setup. ";
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    assert.equal(calls, 1);
    assert.equal(payload.kind, "contact");
    assert.equal(payload.message, "Please explain the setup.");
    assert.match(view.container.querySelector('[role="status"]').textContent, /contact-reference/);
  } finally {
    await view.cleanup();
  }
});

test("homepage form saves once, sends API defaults and focuses its saved confirmation", async () => {
  const view = await mount(EnquiryForm);
  try {
    let calls = 0,
      resolve,
      payload;
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "http://localhost:5166/api/website/enquiries");
      calls++;
      payload = JSON.parse(options.body);
      return new Promise((done) => {
        resolve = done;
      });
    };
    const form = validForm(view.container);
    assert.equal(form.checkValidity(), true);
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    assert.equal(calls, 1);
    assert.equal(form.getAttribute("aria-busy"), "true");
    assert.equal(form.querySelector('button[type="submit"]').disabled, true);
    assert.deepEqual(
      [payload.name, payload.restaurant, payload.city],
      ["Test Owner", "Test Cafe", "Kochi"],
    );
    assert.equal(payload.kind, "demo");
    assert.match(payload.message, /One-month Premium trial request/);
    assert.equal(payload.consent, "true");
    for (const name of ["plan", "preferredTime", "website"])
      assert.equal(payload[name], "");
    await act(async () =>
      resolve(Response.json({ reference: "saved-test-reference" }, { status: 201 })),
    );
    const status = view.container.querySelector('[role="status"]');
    assert.match(status.textContent, /saved-test-reference/);
    assert.equal(document.activeElement, status);
    await click(view.container.querySelector("button"));
    assert.equal(view.container.querySelector('[name="name"]').value, "");
  } finally {
    await view.cleanup();
  }
});

test("form validation blocks invalid phone numbers and missing consent without requests", async () => {
  const view = await mount(EnquiryForm);
  try {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      throw new Error("Must not submit");
    };
    const form = validForm(view.container);
    const phone = form.querySelector('[name="phone"]');
    assert.doesNotThrow(() => new RegExp(`^(?:${phone.pattern})$`, "v"));
    phone.value = "abcdefg";
    assert.equal(form.checkValidity(), false);
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    phone.value = "9000000000";
    form.querySelector('[name="consent"]').checked = false;
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    assert.equal(calls, 0);
  } finally {
    await view.cleanup();
  }
});

test("rate-limit feedback preserves form values and permits a successful retry", async () => {
  const view = await mount(EnquiryForm);
  try {
    globalThis.fetch = async () => Response.json({}, { status: 429 });
    const form = validForm(view.container);
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    const alert = view.container.querySelector('[role="alert"]');
    assert.match(alert.textContent, /Too many requests/);
    assert.equal(document.activeElement, alert);
    assert.equal(form.querySelector('[name="email"]').value, "owner@example.com");
    assert.equal(form.querySelector('button[type="submit"]').disabled, false);
    globalThis.fetch = async () => Response.json({ reference: "retry-reference" }, { status: 201 });
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    assert.match(view.container.querySelector('[role="status"]').textContent, /retry-reference/);
  } finally {
    await view.cleanup();
  }
});

test("unconfirmed API responses and network failures never display a saved confirmation", async () => {
  for (const response of [
    async () => Response.json({}),
    async () => new Response("not-json"),
    async () => Response.json({}, { status: 500 }),
    async () => {
      throw new TypeError("Failed to fetch");
    },
  ]) {
    const view = await mount(EnquiryForm);
    try {
      globalThis.fetch = response;
      const form = validForm(view.container);
      await act(async () =>
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
      );
      assert.ok(view.container.querySelector('[role="alert"]'));
      assert.equal(view.container.querySelector('[role="status"]'), null);
      assert.equal(form.querySelector('[name="restaurant"]').value, " Test Cafe ");
    } finally {
      await view.cleanup();
    }
  }
});

test("whitespace-only details are rejected before fetching", async () => {
  const value = data();
  value.set("name", "   ");
  let calls = 0;
  await assert.rejects(
    sendWebsiteEnquiry(value, "demo", "/api", async () => {
      calls++;
    }),
    /name, restaurant and city/,
  );
  assert.equal(calls, 0);
});

test("a stalled request aborts and produces recoverable timeout feedback", async () => {
  const stalled = (_url, { signal }) =>
    new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
    );
  await assert.rejects(sendWebsiteEnquiry(data(), "demo", "/api", stalled, 5), /timed out/);
});

test("walkthrough tabs and all seven steps select matching screenshots and reset safely", async () => {
  const view = await mount(ProductWalkthroughs);
  try {
    const tabs = [...view.container.querySelectorAll('[role="tab"]')];
    assert.deepEqual(
      tabs.map((tab) => tab.textContent),
      ["Billing", "Kitchen", "Inventory"],
    );
    for (const [index, count] of [
      [0, 2],
      [1, 2],
      [2, 3],
    ]) {
      await click(tabs[index]);
      for (let step = 0; step < count; step++) {
        assert.equal(button(view.container, "Previous walkthrough step").disabled, step === 0);
        assert.equal(button(view.container, "Next walkthrough step").disabled, step === count - 1);
        const current = view.container.querySelector('[aria-current="step"]');
        assert.ok(
          current.textContent.includes(
            view.container.querySelector(".walkthrough-description h3").textContent,
          ),
        );
        const image = view.container.querySelector("figure img");
        await access(path.join(root, "public", image.getAttribute("src")));
        assert.match(image.alt, new RegExp(tabs[index].textContent.toLowerCase()));
        if (step < count - 1) await click(button(view.container, "Next walkthrough step"));
      }
    }
    await click(tabs[0]);
    assert.equal(
      view.container.querySelector(".walkthrough-description h3").textContent,
      "Choose a table",
    );
    await act(async () =>
      tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })),
    );
    assert.equal(tabs[2].getAttribute("aria-selected"), "true");
    assert.equal(document.activeElement, tabs[2]);
    await act(async () =>
      tabs[2].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
    );
    assert.equal(tabs[0].getAttribute("aria-selected"), "true");
  } finally {
    await view.cleanup();
  }
});

test("enlarged walkthrough navigates steps, closes and returns focus", async () => {
  const view = await mount(ProductWalkthroughs);
  try {
    const trigger = view.container.querySelector("figure button");
    await click(trigger);
    const dialog = view.container.querySelector("dialog");
    assert.equal(dialog.open, true);
    await click(button(view.container, "Next enlarged walkthrough step"));
    assert.equal(dialog.querySelector("h2").textContent, "Review items and payments");
    assert.match(dialog.querySelector("img").getAttribute("src"), /billing-1440/);
    assert.equal(button(view.container, "Next enlarged walkthrough step").disabled, true);
    await click(button(view.container, "Close walkthrough screenshot"));
    assert.equal(dialog.open, false);
    assert.equal(document.activeElement, trigger);
  } finally {
    await view.cleanup();
  }
});

test("hero crossfades only after images load and pauses without restoring the switcher strip", async () => {
  const originalObserver = window.IntersectionObserver;
  const originalSetTimeout = window.setTimeout;
  const originalClearTimeout = window.clearTimeout;
  let intersection, advance;
  window.IntersectionObserver = class {
    constructor(callback) {
      intersection = callback;
    }
    observe() {
      intersection([{ isIntersecting: true }]);
    }
    disconnect() {}
  };
  window.setTimeout = (callback, delay, ...args) => {
    if (delay === 6500) {
      advance = callback;
      return 987654;
    }
    return originalSetTimeout.call(window, callback, delay, ...args);
  };
  window.clearTimeout = (id) => {
    if (id === 987654) advance = null;
    else originalClearTimeout.call(window, id);
  };
  const view = await mount(AdminDashboardHero);
  try {
    const hero = view.container.querySelector(".admin-dashboard-hero");
    assert.equal(hero.dataset.animating, "true");
    assert.equal(view.container.querySelector(".admin-hero-controls"), null);
    const overview = view.container.querySelector('img[src*="overview-1440"]');
    await act(async () => overview.dispatchEvent(new Event("load", { bubbles: true })));
    const tick = advance;
    assert.equal(typeof tick, "function");
    await act(async () => tick());
    assert.match(view.container.querySelector('[data-active="true"] img').src, /overview/);
    const billing = view.container.querySelector('img[src*="billing-1440"]');
    await act(async () => billing.dispatchEvent(new Event("load", { bubbles: true })));
    assert.match(view.container.querySelector('[data-active="true"] img').src, /billing/);
    await click(button(view.container, "Pause dashboard animation"));
    assert.equal(hero.dataset.animating, "false");
    assert.equal(advance, null);
    await click(button(view.container, "Play dashboard animation"));
    assert.equal(hero.dataset.animating, "true");
    await act(async () => intersection([{ isIntersecting: false }]));
    assert.equal(hero.dataset.animating, "false");
    assert.equal(advance, null);
  } finally {
    await view.cleanup();
    window.IntersectionObserver = originalObserver;
    window.setTimeout = originalSetTimeout;
    window.clearTimeout = originalClearTimeout;
  }
});

test("hero reduced-motion preference disables autoplay", async () => {
  const original = window.matchMedia;
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  const view = await mount(AdminDashboardHero);
  try {
    assert.equal(view.container.querySelector(".admin-dashboard-hero").dataset.animating, "false");
    assert.equal(button(view.container, "Animation disabled for reduced motion").disabled, true);
    assert.equal(view.container.querySelectorAll(".admin-capture-slide").length, 1);
  } finally {
    await view.cleanup();
    window.matchMedia = original;
  }
});

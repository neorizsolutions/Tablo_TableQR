import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { Window } from "happy-dom";

const root = path.resolve(import.meta.dirname, "..");
await mkdir(path.join(root, ".tmp"), { recursive: true });
const bundles = [];
async function load(dev) {
  const result = await build({
    stdin: {
      contents:
        'export * from "./src/website/festival-calendar.ts"; export * from "./src/website/festival-effects.tsx"; export { BrandLogo } from "./src/website/brand.tsx";',
      resolveDir: root,
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    packages: "external",
    loader: { ".css": "empty" },
    jsx: "automatic",
    define: { "import.meta.env.DEV": String(dev) },
    logLevel: "silent",
  });
  const file = path.join(root, `.tmp/festival-check-${process.pid}-${dev}.mjs`);
  await writeFile(file, result.outputFiles[0].contents);
  bundles.push(file);
  return import(pathToFileURL(file));
}
const festival = await load(true);
const production = await load(false);
const { resolveFestival, festivalSettings, festivalCalendar, festivalDateKey, nextFestivalCheck } =
  festival;
const at = (value) => new Date(`${value}T12:00:00+05:30`);
const window = new Window({ url: "http://localhost:5174/" });
for (const key of ["window", "document", "navigator", "HTMLElement", "Event", "PopStateEvent"])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    writable: true,
    value: key === "window" ? window : window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
after(async () => {
  await window.happyDOM.close();
  await Promise.all(bundles.map((file) => unlink(file)));
});

test("India midnight activates and ends Christmas independently of browser timezone", () => {
  assert.equal(festivalDateKey(new Date("2026-12-13T18:29:59Z")), "2026-12-13");
  assert.equal(resolveFestival(new Date("2026-12-13T18:29:59Z")), null);
  assert.equal(resolveFestival(new Date("2026-12-13T18:30:00Z")).id, "christmas");
  assert.equal(resolveFestival(new Date("2026-12-27T18:29:59Z")).id, "christmas");
  assert.equal(resolveFestival(new Date("2026-12-27T18:30:00Z")), null);
  assert.equal(nextFestivalCheck(new Date("2026-12-13T18:29:59Z")), 1100);
});
test("annual windows cross New Year and movable dates never repeat in an unknown year", () => {
  assert.equal(resolveFestival(at("2026-12-31")).id, "new-year");
  assert.equal(resolveFestival(at("2027-01-02")).id, "new-year");
  assert.equal(resolveFestival(at("2027-01-03")), null);
  assert.equal(resolveFestival(at("2027-09-12")).id, "onam");
  assert.equal(resolveFestival(at("2028-09-12")), null);
  assert.equal(resolveFestival(at("2030-12-25")).id, "christmas");
});
test("Kerala dates, overlap priority, regional settings and switches resolve deterministically", () => {
  assert.equal(resolveFestival(at("2027-04-15")).id, "vishu");
  assert.equal(resolveFestival(at("2026-08-28")).id, "onam");
  assert.equal(
    resolveFestival(at("2026-08-28"), { ...festivalSettings, regions: ["IN"] }).id,
    "raksha-bandhan",
  );
  assert.equal(
    resolveFestival(at("2027-04-15"), { ...festivalSettings, regions: ["IN"] }).id,
    "ram-navami",
  );
  assert.equal(resolveFestival(at("2026-12-25"), { ...festivalSettings, enabled: false }), null);
  assert.equal(resolveFestival(at("2026-12-25"), { ...festivalSettings, override: "off" }), null);
  assert.equal(
    resolveFestival(at("2026-12-25"), { ...festivalSettings, override: "onam" }).id,
    "onam",
  );
  assert.equal(
    resolveFestival(at("2026-12-25"), { ...festivalSettings, override: "missing" }),
    null,
  );
  assert.equal(resolveFestival(new Date("invalid")), null);
  const disabled = festivalCalendar.map((item) => ({ ...item, enabled: false }));
  assert.equal(resolveFestival(at("2026-12-25"), festivalSettings, disabled), null);
});
test("every festival has a valid unique calendar entry and a selectable effect", () => {
  assert.equal(new Set(festivalCalendar.map((item) => item.id)).size, festivalCalendar.length);
  for (const item of festivalCalendar) {
    assert.ok(item.annual || item.windows?.length);
    for (const [start, end] of item.windows ?? []) {
      assert.ok(start <= end);
      assert.equal(festivalDateKey(at(start)), start);
      assert.equal(festivalDateKey(at(end)), end);
    }
    assert.equal(
      resolveFestival(at("2026-06-01"), { ...festivalSettings, override: item.id }).id,
      item.id,
    );
  }
});

async function mount(module, preview) {
  window.history.replaceState(null, "", `/?festival=${preview}`);
  const container = document.createElement("div");
  document.body.append(container);
  const renderer = createRoot(container);
  await act(async () =>
    renderer.render(
      React.createElement(
        module.FestivalProvider,
        null,
        React.createElement(
          "div",
          { className: "website", "data-theme": "dark" },
          React.createElement(module.BrandLogo, { seasonal: true }),
          React.createElement(module.BrandLogo),
          React.createElement(module.FestivalHeroAccent),
        ),
      ),
    ),
  );
  return {
    container,
    cleanup: async () => {
      await act(async () => renderer.unmount());
      container.remove();
    },
  };
}
test("each preview decorates only the opted-in logo and hero without changing theme or storage", async () => {
  window.localStorage.setItem("tablo-website-theme", "dark");
  for (const item of festivalCalendar) {
    const view = await mount(festival, item.id);
    try {
      assert.equal(view.container.querySelectorAll(".festival-logo-accent").length, 1);
      assert.equal(view.container.querySelector(".festival-logo-accent").dataset.festival, item.id);
      assert.equal(view.container.querySelector(".festival-hero-accent").dataset.festival, item.id);
      assert.equal(
        view.container.querySelectorAll(".festival-hero-piece").length,
        item.effect === "christmas" ? 8 : 3,
      );
      assert.equal(
        view.container.querySelectorAll(".festival-logo-particle").length,
        item.effect === "christmas" ? 8 : 4,
      );
      assert.equal(
        view.container.querySelector(".festival-logo-accent").getAttribute("aria-hidden"),
        "true",
      );
      assert.equal(view.container.querySelectorAll(".festival-logo-accent svg").length, 1);
      assert.equal(view.container.querySelector(".website").dataset.theme, "dark");
      assert.equal(window.localStorage.length, 1);
      assert.equal(window.localStorage.getItem("tablo-website-theme"), "dark");
    } finally {
      await view.cleanup();
    }
  }
});
test("open pages re-evaluate previews on history navigation and off restores the plain logo", async () => {
  const view = await mount(festival, "christmas");
  try {
    window.history.replaceState(null, "", "/?festival=onam");
    await act(async () => window.dispatchEvent(new Event("popstate")));
    assert.equal(view.container.querySelector(".festival-logo-accent").dataset.festival, "onam");
    window.history.replaceState(null, "", "/?festival=off");
    await act(async () => window.dispatchEvent(new Event("popstate")));
    assert.equal(view.container.querySelector(".festival-logo-accent"), null);
    assert.equal(view.container.querySelector(".festival-hero-accent"), null);
  } finally {
    await view.cleanup();
  }
});
test("production ignores URL overrides and uses the actual schedule", async () => {
  const view = await mount(production, "off");
  try {
    const expected = production.resolveFestival(new Date());
    assert.equal(
      view.container.querySelector(".festival-logo-accent")?.dataset.festival ?? null,
      expected?.id ?? null,
    );
  } finally {
    await view.cleanup();
  }
});

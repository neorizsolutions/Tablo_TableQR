import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const { canSelectPricing, foodQuote, menuQuote, taxParts } = await load("../src/lib/billing.ts");

test("switching pricing cannot silently discard item GST rates", () => {
  const profile = { mode: "Exclusive", rate: 5, itemRates: { tea: 0, meals: 12 } };
  for (const mode of ["None", "Legacy"]) {
    assert.equal(canSelectPricing(profile, mode), false);
    assert.equal(canSelectPricing({ ...profile, itemRates: {} }, mode), true);
  }
  assert.equal(canSelectPricing(profile, "Inclusive"), true);
  assert.equal(canSelectPricing(profile, "Exclusive"), true);
  assert.deepEqual(profile.itemRates, { tea: 0, meals: 12 });
});

test("legacy restaurant rounding stays channel specific", () => {
  const legacy = { mode: "Legacy", rate: 5 };
  assert.equal(foodQuote(250, legacy, "dineIn").tax, 13);
  assert.equal(foodQuote(10.1, legacy, "parcel").tax, 0.51);
  assert.equal(foodQuote(10.1, legacy, "storefront").tax, 0.5);
  assert.equal(foodQuote(10.3, legacy, "storefront").tax, 0.52);
});

test("tax previews preserve inclusive prices and support no tax or exclusive pricing", () => {
  for (const channel of ["dineIn", "parcel", "storefront"]) {
    assert.deepEqual(foodQuote(1000, { mode: "Inclusive", rate: 5 }, channel), {
      net: 952.38,
      tax: 47.62,
      total: 1000,
    });
    assert.deepEqual(foodQuote(100, { mode: "Exclusive", rate: 12.5 }, channel), {
      net: 100,
      tax: 12.5,
      total: 112.5,
    });
    assert.deepEqual(foodQuote(100, { mode: "None", rate: 0 }, channel), {
      net: 100,
      tax: 0,
      total: 100,
    });
  }
});

test("item overrides group equal rates and preserve zero-rated prices", () => {
  const lines = [
    { id: "a", amount: 105 },
    { id: "b", amount: 112 },
    { id: "c", amount: 50 },
  ];
  const pricing = { mode: "Inclusive", rate: 5, itemRates: { b: 12, c: 0 } };
  assert.deepEqual(menuQuote(lines, pricing, "parcel"), { net: 250, tax: 17, total: 267 });
  pricing.mode = "Exclusive";
  assert.deepEqual(menuQuote(lines, pricing, "dineIn"), { net: 267, tax: 18.69, total: 285.69 });
  assert.equal(
    menuQuote(
      [
        { id: "x", amount: 0.1 },
        { id: "y", amount: 0.1 },
      ],
      pricing,
      "dineIn",
    ).tax,
    0.01,
  );
});

test("tax display conserves odd paise", () => {
  assert.deepEqual(taxParts(1.01, "IntraState"), [
    ["CGST", 0.51],
    ["SGST", 0.5],
  ]);
  assert.deepEqual(taxParts(1.01, "InterState"), [["IGST", 1.01]]);
});

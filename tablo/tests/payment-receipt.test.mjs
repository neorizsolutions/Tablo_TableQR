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

test("printed receipt escapes names, uses recorded amounts and excludes cancelled amounts", async () => {
  const { receiptHtml } = await load("../src/services/receipt-print.ts");
  const html = receiptHtml({
    id: "receipt-1",
    restaurantName: "<script>alert(1)</script>",
    status: "Settled",
    tableNumber: 4,
    totalAmount: 3,
    subtotal: 3,
    tax: 0,
    discount: 0,
    paymentMethod: "Cash",
    settledAtUtc: "2026-11-03T18:30:00Z",
    orders: [
      {
        id: "o",
        orderNumber: 1,
        status: "Served",
        items: [{ id: "i", name: "Coffee & milk", quantity: 1, unitPrice: 3 }],
      },
      {
        id: "x",
        orderNumber: 2,
        status: "Cancelled",
        items: [{ id: "j", name: "Excluded meal", quantity: 1, unitPrice: 999 }],
      },
    ],
  });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("Coffee &amp; milk"));
  assert.ok(!html.includes("Excluded meal"));
  assert.ok(html.includes("3.00"));
  assert.ok(html.includes("Asia/Kolkata"));
  assert.ok(!html.includes("Send items"));
  assert.ok(html.includes("Payment receipt"));
});

test("legacy receipt identifies missing historical profile rather than inventing it", async () => {
  const { receiptHtml } = await load("../src/services/receipt-print.ts");
  const html = receiptHtml({
    id: "old",
    status: "Settled",
    tableNumber: 1,
    totalAmount: 0,
    subtotal: 0,
    tax: 0,
    discount: 0,
    orders: [],
  });
  assert.ok(html.includes("Restaurant identity unavailable"));
});

test("unsettled bills cannot be printed as payment receipts", async () => {
  const { receiptHtml } = await load("../src/services/receipt-print.ts");
  assert.throws(() => receiptHtml({ status: "Open" }), /settled/i);
});

test("configured receipt text is escaped and stored tax remains authoritative", async () => {
  const { receiptHtml } = await load("../src/services/receipt-print.ts");
  const html = receiptHtml({
    id: "b1", status: "Settled", billNumber: "HC-0041", receiptFooter: "Come <again>",
    subtotal: 100, tax: 12, taxInclusive: true, totalAmount: 112, discount: 0, orders: [],
    settledAtUtc: "2026-12-14T12:00:00Z",
  });
  assert.match(html, /HC-0041/);
  assert.match(html, /Come &lt;again&gt;/);
  assert.match(html, /12\.00/);
  assert.doesNotMatch(html, /<again>/);
});

test("invoice registration is escaped and contact preferences block fallback details", async () => {
  const { receiptHtml } = await load("../src/services/receipt-print.ts");
  const bill = {
    id: "b2", status: "Settled", legalName: "Tea <House>", hideContact: true,
    subtotal: 100, tax: 5, totalAmount: 105, discount: 0, orders: [],
    settledAtUtc: "2026-12-14T12:00:00Z",
  };
  const html = receiptHtml({ ...bill, cgst: 2.5, sgst: 2.5 }, { restaurantContactPhone: "9998887777" });
  assert.match(html, /Tea &lt;House&gt;/);
  assert.match(html, /CGST/);
  assert.match(html, /SGST/);
  assert.doesNotMatch(html, /9998887777|IGST/);
  assert.match(receiptHtml({ ...bill, igst: 5 }), /IGST/);
});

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

const { waiterAlerts, newWaiterAlerts } = await load("../src/lib/waiter-orders.ts");
const placed = { id: "a", status: "Placed", tableNumber: 7, orderNumber: 32, groupLabel: "Family" };
const mine = { ...placed, status: "Preparing", assignedWaiterId: "maya" };
const ready = { ...mine, status: "Ready" };

test("a new QR order alerts floor staff once, with the right table and group", () => {
  for (const id of ["maya", "alex"]) {
    const alerts = newWaiterAlerts([], [placed], id);
    assert.equal(alerts.length, 1);
    assert.match(alerts[0].text, /New order.*Table 7.*Family.*#32/);
    assert.deepEqual(newWaiterAlerts([placed], [{ ...placed }], id), []);
    assert.deepEqual(waiterAlerts([mine], id), []);
  }
});

test("ready alerts follow the assignment and clear after service or cancellation", () => {
  assert.equal(newWaiterAlerts([mine], [ready], "maya").length, 1);
  assert.deepEqual(newWaiterAlerts([mine], [ready], "alex"), []);
  assert.deepEqual(newWaiterAlerts([ready], [ready], "maya"), []);
  assert.deepEqual(waiterAlerts([], "maya"), []);
  assert.equal(newWaiterAlerts([ready], [mine], "maya").length, 0);
  assert.equal(newWaiterAlerts([mine], [ready], "maya").length, 1);
});

test("handoff alerts only the new waiter and avoids duplicate ready messages", () => {
  const old = { ...mine, assignedWaiterId: "alex" };
  assert.match(newWaiterAlerts([old], [mine], "maya")[0].text, /Assigned to you/);
  assert.deepEqual(newWaiterAlerts([old], [mine], "alex"), []);
  const alerts = newWaiterAlerts([old], [ready], "maya");
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].text, /Ready to serve/);
});

test("staff-created orders and unrelated changes do not create incoming QR alerts", () => {
  assert.deepEqual(newWaiterAlerts([], [mine], "maya"), []);
  assert.deepEqual(newWaiterAlerts([mine], [{ ...mine, tableNumber: 8 }], "maya"), []);
});

test("paused orders cannot trigger new or ready alerts until the review is resolved", () => {
  const paused = { ...ready, cancellationPending: true };
  assert.deepEqual(waiterAlerts([{ ...placed, cancellationPending: true }, paused], "maya"), []);
  assert.equal(newWaiterAlerts([paused], [ready], "maya").length, 1);
});

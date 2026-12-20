import test, { after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, unlink } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const window = new Window();
for (const key of ["window", "document", "navigator", "HTMLElement", "Event", "localStorage"])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: key === "window" ? window : window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, `.cancellation-ui-${process.pid}.mjs`);
const mocks = {
  "@tanstack/react-router": "export const useNavigate=()=>()=>{};",
  "@microsoft/signalr":
    "export class HubConnectionBuilder {withUrl(){return this} withAutomaticReconnect(){return this} build(){return {on(){},onreconnected(){},start:()=>new Promise(()=>{}),stop:async()=>{}}}}",
  "@/hooks/use-menu": "const data=[]; export const useMenu=()=>({data});",
  "@/hooks/use-auth":
    'export const useAuth=()=>({user:{id:"e",restaurantId:"r",role:"Admin"},roles:["Admin"]}); export const useCanPrintBills=()=>false;',
  "@/hooks/use-navigation-access":
    "export const useNavigationAccess=()=>({data:{allowedMenuIds:[]}});",
  "@/config/navigation": "export const getEmployeeNavItems=()=>[];",
  "@/hooks/use-service-requests":
    "export const useActiveServiceRequests=()=>({data:[]}); export const useManageServiceRequest=()=>({mutateAsync:async()=>{}});",
  "@/services/apiClient": 'export const API_BASE_URL="https://example.test/api";',
  "@/services/service-desk": `export const getBillReview=(...args)=>globalThis.billApi(...args); export const getDiningGroups=async()=>[]; export const getServiceTables=async()=>[{id:'t',tableNumber:8,capacity:4}]; export const serviceDeskRequest=async()=>[]; export const submitStaffOrder=async()=>{throw Error('Unexpected write')}; export const createDiningGroup=submitStaffOrder,splitTableBill=submitStaffOrder,getBillSplitPreview=submitStaffOrder; export class ServiceDeskError extends Error {}`,
  "./floor-recovery": "export const FloorRecovery=()=>null;",
  "./floor-bills": `import React from 'react'; export const FloorBills=({review})=>React.createElement('div',{'data-testid':'bills'},review?.openBills.length?review.openBills[0].billNumber:'No open bill');`,
};
const result = await build({
  stdin: {
    contents:
      'export {ServiceDesk} from "./src/components/service-desk"; export {OrderCardAmount} from "./src/components/order-card-amount";',
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  loader: { ".jpg": "dataurl" },
  packages: "external",
  jsx: "automatic",
  plugins: [
    {
      name: "mocks",
      setup(b) {
        b.onResolve({ filter: /.*/ }, (args) =>
          mocks[args.path] ? { path: args.path, namespace: "mock" } : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: "mock" }, (args) => ({
          contents: mocks[args.path],
          loader: "js",
          resolveDir: root,
        }));
      },
    },
  ],
});
await writeFile(file, result.outputFiles[0].contents);
const { ServiceDesk, OrderCardAmount } = await import(pathToFileURL(file));
after(async () => {
  await window.happyDOM.close();
  await unlink(file);
});
async function mount(t, Component, props) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const el = document.createElement("div");
  document.body.append(el);
  const renderer = createRoot(el);
  const render = async (p) =>
    act(async () =>
      renderer.render(
        React.createElement(QueryClientProvider, { client }, React.createElement(Component, p)),
      ),
    );
  t.after(async () => {
    await act(async () => renderer.unmount());
    client.clear();
    el.remove();
  });
  await render(props);
  return { el, render };
}
async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 25));
  });
}
const props = {
  restaurantId: "r",
  employeeId: "e",
  initialTableId: "t",
  initialGroupId: "whole-table",
  mode: "bills-only",
};
const loaded = {
  tableId: "t",
  tableNumber: 8,
  openBills: [{ billNumber: "BILL-0035", totalAmount: 0 }],
  openBill: null,
  unbilledActiveOrderCount: 0,
  recentSettlements: [],
};
test("cancelled and rejected cards show zero without changing historical totals", async (t) => {
  for (const status of ["cancelled", "rejected", "accepted", "served"]) {
    const snapshot = { status, total: 16 };
    const { el } = await mount(t, OrderCardAmount, snapshot);
    assert.match(
      el.textContent,
      status === "cancelled" || status === "rejected" ? /₹0.*No charge/ : /₹16/,
    );
    assert.equal(snapshot.total, 16);
  }
});
test("whole-table deep link loads its bill automatically and shows loading honestly", async (t) => {
  let resolve;
  const calls = [];
  globalThis.billApi = (...args) => {
    calls.push(args);
    return new Promise((r) => (resolve = r));
  };
  const { el } = await mount(t, ServiceDesk, props);
  assert.match(el.textContent, /Loading bills/);
  assert.doesNotMatch(el.textContent, /No open bill/);
  await act(async () => resolve(loaded));
  await flush();
  assert.deepEqual(calls[0], ["r", "t", undefined]);
  assert.match(el.textContent, /BILL-0035/);
});
test("real group IDs remain isolated when a direct link changes", async (t) => {
  const calls = [];
  globalThis.billApi = async (...args) => {
    calls.push(args);
    return loaded;
  };
  const { render } = await mount(t, ServiceDesk, { ...props, initialGroupId: "group-a" });
  await flush();
  await render({ ...props, initialGroupId: "group-b" });
  await flush();
  assert.deepEqual(
    calls.map((a) => a[2]),
    ["group-a", "group-b"],
  );
});
test("bill failures offer retry instead of a false empty bill", async (t) => {
  let fail = true;
  globalThis.billApi = async () => {
    if (fail) throw Error("offline");
    return loaded;
  };
  const { el } = await mount(t, ServiceDesk, props);
  await flush();
  assert.match(el.textContent, /Could not load bills/);
  assert.doesNotMatch(el.textContent, /No open bill/);
  fail = false;
  const retry = [...el.querySelectorAll("button")].find(
    (b) => b.textContent === "Retry loading bills",
  );
  await act(async () => retry.click());
  await flush();
  assert.match(el.textContent, /BILL-0035/);
});
test("a successfully loaded empty bill still shows the empty state", async (t) => {
  globalThis.billApi = async () => ({ ...loaded, openBills: [] });
  const { el } = await mount(t, ServiceDesk, props);
  await flush();
  assert.match(el.textContent, /No open bill/);
  assert.doesNotMatch(el.textContent, /Loading bills|Could not load/);
});

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Window } from "happy-dom";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { apiFixturePlugin } from "./helpers/phase-7-api.mjs";
import { fixtureApi, calls, restaurantId, outletId, itemId } from "./fixtures/phase-7-modules.mjs";

const window = new Window({ url: "http://localhost" });
for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "Element", "Node", "NodeFilter", "Event", "CustomEvent", "MutationObserver", "ResizeObserver", "localStorage"])
  Object.defineProperty(globalThis, key, { configurable: true, value: key === "window" ? window : window[key] });
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const file = path.resolve(".grouped-sidebar-" + process.pid + ".mjs");
const result = await build({ stdin: { contents: 'export {GroupedWorkspaceNavigation} from "./src/components/grouped-workspace-navigation"; export {NAVIGATION_REGISTRY,getEmployeeNavItems} from "./src/config/navigation"; export {TooltipProvider} from "./src/components/ui/tooltip"; export {sidebarGroup,WORKSPACE_GROUPS} from "./src/config/sidebar-navigation";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", loader: { ".jpg": "dataurl" }, plugins: [apiFixturePlugin] });
await writeFile(file, result.outputFiles[0].text);
const { GroupedWorkspaceNavigation,NAVIGATION_REGISTRY,getEmployeeNavItems,sidebarGroup,WORKSPACE_GROUPS,TooltipProvider } = await import(pathToFileURL(file));

after(async () => { await unlink(file); await window.happyDOM.close(); });

async function mount(t, Component, props, fail = false, api = fixtureApi) {
  globalThis.phase7Api = api;
  globalThis.phase7Fail = fail;
  calls.length = 0;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  const el = document.createElement("div"); document.body.append(el);
  const renderer = createRoot(el);
  await act(async () => renderer.render(React.createElement(QueryClientProvider, { client }, React.createElement(Component, props))));
  await act(async () => new Promise(resolve => setTimeout(resolve, 40)));
  t.after(async () => { await act(async () => renderer.unmount()); client.clear(); el.remove(); });
  return el;
}
const button = (el, text) => [...el.querySelectorAll("button")].find(node => node.textContent.includes(text));
async function fill(el, selector, value) {
  const target = el.querySelector(selector); assert.ok(target, selector);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(target, value);
  await act(async () => target.dispatchEvent(new window.Event("input", { bubbles: true })));
}



function NavHarness(props){return React.createElement(TooltipProvider,null,React.createElement(GroupedWorkspaceNavigation,{items:getEmployeeNavItems('Admin',null),storageKey:'test-group-pins',pathname:'/',rail:false,onExpand:()=>{},renderItem:item=>React.createElement('a',{'data-menu':item.id,href:item.to},item.label),...props}));}
test('every current module retains exactly one group or original utility entry',()=>{
 const grouped=WORKSPACE_GROUPS.flatMap(g=>NAVIGATION_REGISTRY.filter(i=>sidebarGroup(i)===g.id));
 const excluded=NAVIGATION_REGISTRY.filter(i=>i.id==='overview'||i.section==='utility');
 assert.equal(new Set(grouped.map(i=>i.id)).size,grouped.length);
 assert.deepEqual([...grouped,...excluded].map(i=>i.id).sort(),NAVIGATION_REGISTRY.map(i=>i.id).sort());
 assert.deepEqual(WORKSPACE_GROUPS.map(g=>g.label),['Service & Orders','Billing','Inventory','Reports','Management']);
});
test('accordion opens one group and retains every permitted module link',async t=>{
 const el=await mount(t,NavHarness,{});
 assert.equal(el.querySelectorAll('button[aria-expanded="true"]').length,0);
 for(const group of WORKSPACE_GROUPS){
  await act(async()=>el.querySelector(`button[aria-label="${group.label}"]`).click());
  assert.equal(el.querySelectorAll('button[aria-expanded="true"]').length,1);
  const panel=el.querySelector(`[aria-label="${group.label} modules"]`);assert.equal(panel.hidden,false);
  const expected=getEmployeeNavItems('Admin',null).filter(i=>sidebarGroup(i)===group.id).map(i=>i.id);
  assert.deepEqual([...panel.querySelectorAll('[data-menu]')].map(a=>a.dataset.menu),expected);
 }
});
test('active deep link automatically opens its group',async t=>{
 const el=await mount(t,NavHarness,{pathname:'/inventory',activeTab:'lots'});
 assert.equal(el.querySelector('button[aria-label="Inventory"]').getAttribute('aria-expanded'),'true');
 assert.equal(el.querySelector('[aria-label="Inventory modules"]').hidden,false);
});
test('empty permissions expose no menus, groups or pinned links',async t=>{
 const el=await mount(t,NavHarness,{items:[]});
 assert.equal(el.querySelectorAll('a').length,0);assert.equal(el.querySelectorAll('button').length,0);
});
test('restricted role receives only permitted modules',async t=>{
 const allowed=getEmployeeNavItems('Waiter',['staff-order-taking']);
 const el=await mount(t,NavHarness,{items:allowed});
 assert.equal(el.querySelector('[aria-label="Management"]'),null);
 assert.equal(el.querySelector('[data-menu="cashier-billing"]'),null);
 assert.ok(el.querySelector('[data-menu="staff-order-taking"]'));
});
test('pins are capped at three and saved separately per account',async t=>{
 const key='test-pins-isolation';localStorage.removeItem(key);
 const el=await mount(t,NavHarness,{storageKey:key});
 assert.equal(el.querySelector('[aria-label="Pin Recipes & Costing"]').disabled,true);
 await act(async()=>el.querySelector('[aria-label="Unpin Cashier"]').click());
 assert.equal(el.querySelector('[aria-label="Pin Recipes & Costing"]').disabled,false);
 await act(async()=>el.querySelector('[aria-label="Inventory"]').click());
 await act(async()=>el.querySelector('[aria-label="Pin Recipes & Costing"]').click());
 assert.deepEqual(JSON.parse(localStorage.getItem(key)),['staff-order-taking','orders-servicedesk','inventory-recipes']);
 assert.equal(localStorage.getItem('different-account'),null);
});
test('collapsed rail expands the chosen group without navigating away',async t=>{
 let expansions=0;
 const el=await mount(t,NavHarness,{rail:true,onExpand:()=>expansions++});
 await act(async()=>el.querySelector('[aria-label="Reports"]').click());
 assert.equal(expansions,1);assert.equal(el.querySelector('[aria-label="Reports modules"]'),null);
});

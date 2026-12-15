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
const file = path.resolve(".phase7-modules-" + process.pid + ".mjs");
const result = await build({ stdin: { contents: 'export {CustomerVisitBill} from "./src/components/customer-visit-bill";export {RestaurantFeedback} from "./src/components/restaurant-feedback";export {OutletStorefrontSettingsManager} from "./src/components/outlet-storefront-settings-manager";export {StorefrontOrdering} from "./src/components/storefront-ordering";export {CentralKitchenManager} from "./src/components/central-kitchen-manager";export {NotificationCentre} from "./src/components/notification-centre";export {NotificationPreferences} from "./src/components/notification-preferences";export {WaiterPerformance} from "./src/components/waiter-performance";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", loader: { ".jpg": "dataurl" }, plugins: [apiFixturePlugin] });
await writeFile(file, result.outputFiles[0].text);
const { CustomerVisitBill, RestaurantFeedback, StorefrontOrdering, CentralKitchenManager, OutletStorefrontSettingsManager, NotificationCentre, NotificationPreferences, WaiterPerformance } = await import(pathToFileURL(file));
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

test("storefront starts empty and sends real menu IDs, quantities and cooking notes", async t => {
  const el = await mount(t, StorefrontOrdering);
  assert.match(el.textContent, /Your cart is empty/);
  assert.doesNotMatch(el.textContent, /Aarav Mehta|Paneer Butter Masala|Heritage Restaurant/);
  assert.ok(calls.some(call => call.endpoint === `/storefront/outlets/${outletId}/menu`));
  await act(async () => el.querySelector('[aria-label="Add QA Green Bowl"]').click());
  await fill(el, '[aria-label="Your name"]', "QA Guest");
  await fill(el, '[aria-label="Your phone number"]', "9000000000");
  await fill(el, '[aria-label="Delivery address"]', "QA Road");
  await fill(el, '[aria-label^="Cooking note for"]', "Less salt");
  await act(async () => el.querySelector('[aria-label="Add one QA Green Bowl"]').click());
  await act(async () => button(el, "Place Order").click());
  const payload = JSON.parse(calls.find(call => call.endpoint === "/storefront/checkout").options.body);
  assert.equal(payload.outletId, outletId);
  assert.equal(payload.items[0].menuItemId, itemId);
  assert.equal(payload.items[0].quantity, 2);
  assert.equal(payload.items[0].cookingNotes, "Less salt");
});

test("storefront charges delivery only while the cart contains food", async t => {
  const api = async (endpoint, options) => {
    const result = await fixtureApi(endpoint, options);
    return endpoint === "/storefront/outlets"
      ? result.map(outlet => ({ ...outlet, deliveryBaseFee: 40, freeDeliveryAboveAmount: 799 }))
      : result;
  };
  const el = await mount(t, StorefrontOrdering, undefined, false, api);
  assert.match(button(el, "Place Order").textContent, /₹0\.00/);
  await act(async () => el.querySelector('[aria-label="Add QA Green Bowl"]').click());
  assert.match(button(el, "Place Order").textContent, /₹307\.00/);
  await act(async () => el.querySelector('[aria-label="Remove one QA Green Bowl"]').click());
  assert.match(el.textContent, /Your cart is empty/);
  assert.match(button(el, "Place Order").textContent, /₹0\.00/);
  assert.equal(calls.some(call => call.endpoint === "/storefront/checkout"), false);
});

test("central kitchen previews only selected API outlets with server menu items", async t => {
  const el = await mount(t, CentralKitchenManager, { restaurantId });
  await act(async () => button(el, "Menu Publishing").click());
  assert.doesNotMatch(el.textContent, /Heritage Restaurant|Coastal Heritage/);
  assert.equal(button(el, "Preview & Publish").disabled, true);
  await act(async () => el.querySelector('input[type="checkbox"]').click());
  await act(async () => button(el, "Preview & Publish").click());
  const call = calls.find(call => call.endpoint.endsWith("/menu-publish/preview"));
  assert.deepEqual(JSON.parse(call.options.body).targetOutletIds, [outletId]);
  assert.ok(document.querySelector('[aria-label="Outlet price for QA Green Bowl"]'));
});

test("storefront API failure shows an error without sample restaurants", async t => {
  const el = await mount(t, StorefrontOrdering, {}, true);
  assert.match(el.textContent, /Outlets could not load/);
  assert.doesNotMatch(el.textContent, /Heritage Restaurant|QA Riverside/);
});

test("production API 404 responses cannot fall back to demo CRM records", async () => {
  const output = path.resolve(".phase7-api-" + process.pid + ".mjs");
  const built = await build({ stdin: { contents: 'export {apiClient} from "./src/services/apiClient";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node", packages: "external", define: { "import.meta.env": '{"DEV":false}' } });
  await writeFile(output, built.outputFiles[0].text);
  const original = globalThis.fetch;
  try {
    const { apiClient } = await import(pathToFileURL(output));
    globalThis.fetch = async () => new Response(JSON.stringify({ message: "Module unavailable" }), { status: 404, headers: { "Content-Type": "application/json" } });
    await assert.rejects(apiClient("/restaurants/qa/crm/customers"), /Module unavailable/);
  } finally { globalThis.fetch = original; await unlink(output); }
});

test("outlet forms preserve configured zero fees and warn for unsaved changes", async t => {
  const el = await mount(t, OutletStorefrontSettingsManager, { restaurantId });
  assert.equal(el.querySelector('[aria-label="Minimum order amount"]').value, "0");
  assert.equal(el.querySelector('[aria-label="Delivery base fee"]').value, "0");
  assert.equal(el.querySelector('[aria-label="Free delivery threshold"]').value, "0");
  assert.equal(globalThis.phase7Blocker.enableBeforeUnload, false);
  await fill(el, '[aria-label="Delivery base fee"]', "25");
  assert.equal(globalThis.phase7Blocker.enableBeforeUnload, true);
  assert.match(el.textContent, /Unsaved outlet changes/);
});


test("required storefront modifier groups prevent incomplete checkout and enforce maximum choices", async t => {
  const api = async (endpoint, options) => {
    const result = await fixtureApi(endpoint, options);
    if (endpoint.endsWith(`/storefront/outlets/${outletId}/menu`)) return result.map(item => ({...item, modifierGroups: [{id: "group", name: "Required sauce", minSelections: 1, maxSelections: 1, options: [{id: "option-one", name: "Green sauce", priceDelta: 7, isAvailable: true}, {id: "option-two", name: "Red sauce", priceDelta: 8, isAvailable: true}]}]}));
    return result;
  };
  const el = await mount(t, StorefrontOrdering, undefined, false, api);
  await act(async () => el.querySelector('[aria-label="Add QA Green Bowl"]').click());
  assert.match(el.textContent, /Select at least 1 options/);
  await fill(el, '[aria-label="Your name"]', "QA Guest");
  await fill(el, '[aria-label="Your phone number"]', "9000000000");
  await fill(el, '[aria-label="Delivery address"]', "QA Road");
  await act(async () => button(el, "Place Order").click());
  assert.equal(calls.some(call => call.endpoint === "/storefront/checkout"), false);
  const options = el.querySelectorAll('fieldset input[type="checkbox"]');
  await act(async () => options[0].click());
  assert.equal(options[1].disabled, true);
  await act(async () => button(el, "Place Order").click());
  const payload = JSON.parse(calls.find(call => call.endpoint === "/storefront/checkout").options.body);
  assert.equal(payload.items[0].modifiers[0].modifierOptionId, "option-one");
});

test("notification unread state comes from the server and read-all uses its durable API", async t => {
  let unread = 3;
  globalThis.phase7HubCalls = [];
  globalThis.phase7HubHandlers = {};
  t.after(() => {delete globalThis.phase7HubCalls; delete globalThis.phase7HubHandlers;});
  const requests = [];
  const api = async (endpoint, options = {}) => {
    requests.push({endpoint, options});
    if (endpoint.endsWith('/preferences')) return {soundEnabled: false, volume: 20, sound: "bell"};
    if (endpoint.endsWith('/read-all')) {unread = 0; return;}
    return {items: [], unread, total: 0, page: 1, pageSize: 50};
  };
  const el = await mount(t, NotificationCentre, {restaurantId, employeeId: "qa-employee"}, false, api);
  const trigger = el.querySelector('[aria-label="Notifications, 3 unread"]');
  assert.ok(trigger);
  assert.deepEqual(globalThis.phase7HubCalls, ["JoinNotificationGroup"]);
  await act(async () => globalThis.phase7HubHandlers.reconnected());
  assert.equal(globalThis.phase7HubCalls.length, 2);
  unread = 4;
  await act(async () => globalThis.phase7HubHandlers.NotificationsChanged());
  await act(async () => new Promise(resolve => setTimeout(resolve, 40)));
  assert.ok(el.querySelector('[aria-label="Notifications, 4 unread"]'));
  await act(async () => trigger.click());
  const mark = button(document.body, "Mark all as read");
  assert.ok(mark);
  await act(async () => mark.click());
  await act(async () => new Promise(resolve => setTimeout(resolve, 40)));
  assert.ok(requests.some(r => r.endpoint.endsWith('/notifications/read-all') && r.options.method === "PUT"));
  assert.ok(el.querySelector('[aria-label="Notifications, 0 unread"]'));
  assert.equal(localStorage.getItem(`tablo-alerts-v1:${restaurantId}:qa-employee`), null);
});

test("waiter performance displays server ranks, original-rating average, counts and individual trend request", async t => {
  const requests = [];
  const api = async endpoint => {
    requests.push(endpoint);
    return {minimumRatings: 3, activeWaiters: 4, ordersHandled: 21, totalRatings: 6, average: 4.166666,
      roster: [{id:"maya", name:"Maya", ordersHandled:21}],
      rows:[{id:"maya", name:"Maya", count:6, average:4.17, fiveStars:2, leader:true, rank:2, ordersHandled:21, distribution:[0,0,1,3,2]}],
      trends:[{month:"2026-12",count:6,average:4.166666}], comments:[]};
  };
  const el = await mount(t, WaiterPerformance, {restaurantId, expanded:true}, false, api);
  assert.match(el.textContent, /#2.*Maya/);
  assert.match(el.textContent, /Active waiters4/);
  assert.match(el.textContent, /21 orders handled/);
  const select = [...el.querySelectorAll('select')].find(node => node.textContent.includes('All waiters'));
  await act(async () => {select.value="maya";select.dispatchEvent(new window.Event("change",{bubbles:true}));});
  assert.ok(requests.some(endpoint => endpoint.includes("waiterId=maya")));
});

test("shared notification preference controls preserve zero volume and unrelated saved categories", async t => {
  let preference = {soundEnabled:false, volume:0, sound:"chime", mutedKinds:["stock"]};
  const requests=[];
  const api=async(endpoint,options={})=>{
    requests.push({endpoint,options});
    if(options.method==='PUT') preference=JSON.parse(options.body);
    return preference;
  };
  const el=await mount(t,NotificationPreferences,{restaurantId,employeeId:"qa"},false,api);
  assert.equal(el.querySelector('[aria-label="Alert volume"]').value,"0");
  const select=el.querySelector('[aria-label="Alert sound"]');
  await act(async()=>{select.value="bell";select.dispatchEvent(new window.Event("change",{bubbles:true}));});
  await act(async()=>new Promise(resolve=>setTimeout(resolve,30)));
  const payload=JSON.parse(requests.find(request=>request.options.method==='PUT').options.body);
  assert.deepEqual(payload.mutedKinds,["stock"]);assert.equal(payload.volume,0);assert.equal(payload.sound,"bell");
  assert.match(el.textContent,/Preferences saved/);
});


test("restaurant feedback submits all restaurant scores without employee attribution", async t => {
  const submitted = [];
  const el = await mount(t, RestaurantFeedback, {prompt:{eligible:true,rated:false},rate:async rating=>submitted.push(rating)});
  assert.match(el.textContent, /Optional feedback/);
  assert.equal(button(el,"Submit restaurant rating").disabled,true);
  for (const label of ["Overall experience", "Food", "Restaurant service", "Ambience"]) {
    await act(async()=>el.querySelector(`[aria-label="${label}: 4 stars"]`).click());
  }
  assert.equal(button(el,"Submit restaurant rating").disabled,false);
  await act(async()=>button(el,"Submit restaurant rating").click());
  assert.deepEqual(submitted,[{overallRating:4,foodRating:4,serviceRating:4,ambianceRating:4,comments:""}]);
  assert.match(el.textContent,/Thank you for rating your restaurant visit/);
});

test("restaurant feedback is hidden before food is served and prevents repeat ratings", async t => {
  const hidden = await mount(t,RestaurantFeedback,{prompt:{eligible:false,rated:false},rate:async()=>assert.fail("not eligible")});
  assert.equal(hidden.querySelector("form"),null);
  const rated = await mount(t,RestaurantFeedback,{prompt:{eligible:true,rated:true},rate:async()=>assert.fail("already rated")});
  assert.equal(rated.querySelector("form"),null);
  assert.match(rated.textContent,/Thank you/);
});


test("customer bills offer Google reviews without requiring an internal rating", async t => {
  const bill = {id:"qa-bill",tableNumber:2,status:"Open",orders:[],subtotal:100,tax:5,totalAmount:105,paidAmount:0,remainingAmount:105};
  const el = await mount(t,CustomerVisitBill,{bills:[bill],googleReviewUrl:"https://g.page/r/qa/review"});
  const link = [...el.querySelectorAll("a")].find(node=>node.textContent.includes("Review us on Google"));
  assert.ok(link);
  assert.equal(link.href,"https://g.page/r/qa/review");
  assert.equal(link.target,"_blank");
  assert.match(link.rel,/noopener/);
  assert.match(link.rel,/noreferrer/);
  assert.match(el.textContent,/separate from feedback/);
});

for (const [label,url,bills] of [
  ["unconfigured",null,[{id:"qa",orders:[],status:"Settled",subtotal:0,tax:0,totalAmount:0,paidAmount:0,remainingAmount:0}]],
  ["unsafe","javascript:alert(1)",[{id:"qa",orders:[],status:"Settled",subtotal:0,tax:0,totalAmount:0,paidAmount:0,remainingAmount:0}]],
  ["lookalike host","https://google.com.evil.test/review",[{id:"qa",orders:[],status:"Settled",subtotal:0,tax:0,totalAmount:0,paidAmount:0,remainingAmount:0}]],
  ["no bill","https://g.page/r/qa/review",[]],
]) test(`Google review button is hidden for ${label}`,async t=>{
  const el=await mount(t,CustomerVisitBill,{bills,googleReviewUrl:url});
  assert.equal(el.querySelector("a"),null);
});


test("notification preferences save the school-bell choice without changing volume or muted categories",async t=>{
 const writes=[];
 let preferences={soundEnabled:true,sound:"chime",volume:35,mutedKinds:["stock"]};
 const api=async(endpoint,options={})=>{
  if(options.method==="PUT"){preferences=JSON.parse(options.body);writes.push(preferences);}
  return preferences;
 };
 const el=await mount(t,NotificationPreferences,{restaurantId,employeeId:"qa"},false,api);
 const select=el.querySelector('[aria-label="Alert sound"]');
 assert.ok([...select.options].some(option=>option.value==="school-bell"));
 select.value="school-bell";
 await act(async()=>select.dispatchEvent(new window.Event("change",{bubbles:true})));
 assert.equal(writes[0].sound,"school-bell");assert.equal(writes[0].volume,35);
 assert.deepEqual(writes[0].mutedKinds,["stock"]);
});

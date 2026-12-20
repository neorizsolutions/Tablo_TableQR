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
const file = path.resolve(".qr-guest-feedback-" + process.pid + ".mjs");
const result = await build({ stdin: { contents: 'export {QrGuestFeedback} from "./src/components/qr-guest-feedback";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", loader: { ".jpg": "dataurl" }, plugins: [apiFixturePlugin] });
await writeFile(file, result.outputFiles[0].text);
const { QrGuestFeedback } = await import(pathToFileURL(file));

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



const endpoint=`/restaurants/${restaurantId}/crm/feedback`;
const qr={id:itemId,restaurantId,billId:'11111111-1111-4111-8111-111111111112',channel:'QrDineIn',tableNumber:7,overallRating:4,foodRating:5,serviceRating:3,ambianceRating:4,comments:'QR food was good',status:'New',createdAtUtc:'2026-12-15T10:00:00Z'};
test('feedback page shows QR bill feedback and excludes other sources and tenants',async t=>{
 const requests=[];
 const data=[qr,{...qr,id:'other-source',channel:'Google',comments:'Exclude external review'},{...qr,id:'other-tenant',restaurantId:outletId,comments:'Exclude other tenant'},{...qr,id:'no-bill',billId:null,comments:'Exclude unlinked feedback'}];
 const el=await mount(t,QrGuestFeedback,{restaurantId},false,async path=>{requests.push(path);return data;});
 assert.match(el.textContent,/QR food was good/);assert.match(el.textContent,/Table 7/);
 assert.ok(el.querySelector('[aria-label="Overall rating 4 out of 5"]'));
 assert.doesNotMatch(el.textContent,/Exclude|Customer Directory|Loyalty|Google|Connect|Add customer/);
 assert.deepEqual(requests,[endpoint]);
});
test('QR feedback empty state is distinct from failure',async t=>{
 const el=await mount(t,QrGuestFeedback,{restaurantId},false,async()=>[]);
 assert.match(el.textContent,/No QR customer feedback yet/);assert.match(el.textContent,/No ratings yet/);
 assert.doesNotMatch(el.textContent,/could not load/);
});
test('feedback failure exposes retry without an empty summary',async t=>{
 const el=await mount(t,QrGuestFeedback,{restaurantId},false,async()=>{throw new Error('Unavailable');});
 assert.match(el.textContent,/Feedback could not load/);assert.ok(button(el,'Try again'));
 assert.doesNotMatch(el.textContent,/No QR customer feedback yet/);
});
test('mark reviewed updates only the selected feedback and reloads the list',async t=>{
 const requests=[];let reviewed=false;
 const api=async(path,options)=>{requests.push({path,options});if(options?.method==='PATCH'){reviewed=true;return {id:qr.id,status:'Reviewed'};}return [{...qr,status:reviewed?'Reviewed':'New'}];};
 const el=await mount(t,QrGuestFeedback,{restaurantId},false,api);
 await act(async()=>button(el,'Mark reviewed').click());
 await act(async()=>new Promise(r=>setTimeout(r,40)));
 const write=requests.find(r=>r.options?.method==='PATCH');
 assert.equal(write.path,`${endpoint}/${qr.id}`);assert.deepEqual(JSON.parse(write.options.body),{status:'Reviewed'});
 assert.match(el.textContent,/Reviewed/);assert.equal(button(el,'Mark reviewed'),undefined);
});

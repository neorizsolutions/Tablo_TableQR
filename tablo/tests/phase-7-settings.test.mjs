import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFile,unlink} from 'node:fs/promises';
import {build} from 'esbuild';
import {Window} from 'happy-dom';
import React,{act} from 'react';
const window=new Window({url:'http://localhost'});
for(const key of ['window','document','navigator','HTMLElement','Event'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?window:window[key]});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=await import('react-dom/client');
const file=path.resolve('.settings-test-'+process.pid+'.mjs');
const mocks={
 'settings':'export const useSettings=()=>globalThis.settingsFixture;',
 'router':'export const useBlocker=options=>{globalThis.settingsBlocker=options;};',
 'billing':'export const BillingSettings=()=>null;',
 'waiter':'export const WaiterSettings=()=>null;',
 'cancellation':'export const CancellationSettings=()=>null;',
 'printing':'export const KitchenPrintingSettingsModal=()=>null;',
};
const result=await build({stdin:{contents:'export {RestaurantSettings} from "./src/components/restaurant-settings";export {finishConfirmation,getConfirmation} from "./src/lib/confirmation";',resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node',packages:'external',jsx:'automatic',plugins:[{name:'isolated-settings-fixtures',setup(b){
 for(const [filter,name] of [[/^@\/hooks\/use-settings$/,'settings'],[/^@tanstack\/react-router$/,'router'],[/^\.\/billing-settings$/,'billing'],[/^\.\/waiter-orders$/,'waiter'],[/^\.\/cancellation-review$/,'cancellation'],[/^\.\/kitchen-printing-settings$/,'printing']])b.onResolve({filter},()=>({path:name,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:mocks[args.path],loader:'js'}));
}}]});
await writeFile(file,result.outputFiles[0].text);
const {RestaurantSettings,finishConfirmation,getConfirmation}=await import(pathToFileURL(file));
after(async()=>{await unlink(file);await window.happyDOM.close();});

test('restaurant settings save, remove and validate the Google review link',async()=>{
 const calls=[];
 globalThis.settingsFixture={settings:{restaurantName:'Cafe',isAcceptingOrders:true,googleReviewUrl:'https://g.page/r/old/review'},isLoading:false,error:null,isUpdating:false,isUpdatingProfile:false,updateProfile:async payload=>calls.push(payload)};
 const el=document.createElement('div');document.body.append(el);const root=createRoot(el);
 try {
  await act(async()=>root.render(React.createElement(RestaurantSettings,{restaurantId:'cafe',menu:[]})));
  assert.equal(el.querySelector('[aria-label="Google review link"]').value,'https://g.page/r/old/review');
  async function changeAndSave(value){
   const input=el.querySelector('[aria-label="Google review link"]');
   Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);
   await act(async()=>input.dispatchEvent(new window.Event('input',{bubbles:true})));
   await act(async()=>el.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  }
  await changeAndSave('https://g.page/r/new/review');
  assert.equal(calls[0].googleReviewUrl,'https://g.page/r/new/review');
  await changeAndSave('');
  assert.equal(calls[1].googleReviewUrl,'');
  await changeAndSave('https://google.com.evil.test/review');
  assert.equal(calls.length,2);
 } finally {await act(async()=>root.unmount());el.remove();}
});
test('profile drafts survive refreshed data, warn on leaving and save through the original API payload',async()=>{
 const calls=[];const source={restaurantName:'Cafe',restaurantAddress:'Main road',isAcceptingOrders:true};
 globalThis.settingsFixture={settings:source,isLoading:false,error:null,isUpdating:false,isUpdatingProfile:false,updateProfile:async payload=>{calls.push(payload);return payload;},updateAcceptingOrders:async()=>{}};
 const el=document.createElement('div');document.body.append(el);const root=createRoot(el);
 const render=()=>act(async()=>root.render(React.createElement(RestaurantSettings,{restaurantId:'cafe',menu:[]})));
 try{
  await render();const input=el.querySelector('input[autocomplete="organization"]');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'Cafe updated');
  await act(async()=>input.dispatchEvent(new window.Event('input',{bubbles:true})));
  assert.equal(globalThis.settingsBlocker.enableBeforeUnload,true);
  globalThis.settingsFixture={...globalThis.settingsFixture,settings:{...source,restaurantName:'Background refresh'}};
  await render();assert.equal(el.querySelector('input[autocomplete="organization"]').value,'Cafe updated');
  const pending=globalThis.settingsBlocker.shouldBlockFn({current:{pathname:'/admin',search:{tab:'settings'}},next:{pathname:'/staff',search:{}}});assert.match(getConfirmation().title,/unsaved/);finishConfirmation(false);assert.equal(await pending,true);
  await act(async()=>el.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  assert.equal(calls[0].restaurantName,'Cafe updated');assert.equal(calls[0].restaurantAddress,'Main road');assert.equal(globalThis.settingsBlocker.enableBeforeUnload,false);
 }finally{await act(async()=>root.unmount());el.remove();}
});

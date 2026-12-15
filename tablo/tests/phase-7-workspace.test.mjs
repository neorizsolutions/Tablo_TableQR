import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, unlink } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';
import { Window } from 'happy-dom';
import React, { act } from 'react';
const window = new Window({url:'http://localhost'});
for (const key of ['window','document','navigator','HTMLElement','Event','localStorage']) Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?window:window[key]});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=await import('react-dom/client');
const file=path.resolve('.phase7-test-'+process.pid+'.mjs');
const result=await build({stdin:{contents:'export * from "./src/components/workspace-theme";export {getRouteMenuItem,getEmployeeNavItems} from "./src/config/navigation";export {activeOperationalAlerts} from "./src/lib/operational-alerts";',resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node',packages:'external',jsx:'automatic'});
await writeFile(file,result.outputFiles[0].text);
const {WorkspaceThemeScope,WORKSPACE_THEME_KEY,readWorkspaceTheme,getRouteMenuItem,getEmployeeNavItems,activeOperationalAlerts}=await import(pathToFileURL(file));
after(async()=>{await unlink(file);await window.happyDOM.close();});
test('themes persist independently, follow cross-tab changes and clean up on exit',async()=>{
  localStorage.setItem('tablo-website-theme','light');localStorage.setItem(WORKSPACE_THEME_KEY,'dark');
  const el=document.createElement('div');document.body.append(el);const root=createRoot(el);
  try {
    await act(async()=>root.render(React.createElement(WorkspaceThemeScope)));
    assert.equal(document.body.dataset.appTheme,'dark');
    const select=el.querySelector('select');
    await act(async()=>{select.value='light';select.dispatchEvent(new window.Event('change',{bubbles:true}));});
    assert.equal(document.body.dataset.appTheme,'light');assert.equal(localStorage.getItem(WORKSPACE_THEME_KEY),'light');
    localStorage.setItem(WORKSPACE_THEME_KEY,'default');
    await act(async()=>window.dispatchEvent(new window.StorageEvent('storage',{key:WORKSPACE_THEME_KEY,newValue:'default'})));
    assert.equal(document.body.dataset.appTheme,'default');assert.equal(select.value,'default');
    assert.equal(localStorage.getItem('tablo-website-theme'),'light');
    assert.equal(readWorkspaceTheme('invalid'),'default');
  } finally {await act(async()=>root.unmount());el.remove();}
  assert.equal(document.body.hasAttribute('data-app-theme'),false);
});
test('settings route requires the existing menu-management grant and rejects unknown tabs',()=>{
  assert.equal(getRouteMenuItem('/admin','settings','Admin',null).id,'menu-management');
  assert.equal(getRouteMenuItem('/admin','settings','Waiter',['menu-management']),undefined);
  assert.equal(getEmployeeNavItems('Waiter',[]).some(item=>item.id==='menu-management'),false);
  assert.equal(getRouteMenuItem('/admin','unrecognised','Admin',null),undefined);
});

test('active alerts isolate assignment recipients, gate manager requests and deduplicate keys',()=>{
 const waiter={id:'order',status:'Accepted',orderNumber:12,tableNumber:4,assignedWaiterId:'maya',assignedAtUtc:'2026-12-14T10:00:00Z'};
 const request={id:'request',order_number:14,table_number:6,cancellationRequestId:'review'};
 assert.equal(activeOperationalAlerts([request],[waiter],'alex',false).length,0);
 const own=activeOperationalAlerts([request],[waiter,waiter],'maya',false);
 assert.equal(own.length,1);assert.match(own[0].text,/Assigned to you/);assert.equal(own[0].tableNumber,4);
 const manager=activeOperationalAlerts([request],[waiter],'maya',true);assert.equal(manager.length,2);assert.match(manager[1].text,/Cancellation approval/);
 assert.equal(activeOperationalAlerts([],[{...waiter,cancellationPending:true}],'maya',false).length,0);
});

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { writeFile, unlink } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { Window } from 'happy-dom';
import React, { act } from 'react';

const window = new Window();
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event'])
  Object.defineProperty(globalThis, key, { configurable: true, value: key === 'window' ? window : window[key] });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import('react-dom/client');
const file = path.resolve(`.phase7-layout-${process.pid}.mjs`);
const stubs = {
  'use-auth': 'export const useAuth=()=>({user:{id:"qa",restaurantId:"qa",role:"Admin"},roles:["Admin"]});',
  'use-navigation-access': 'export const useNavigationAccess=()=>globalThis.layoutPermissions;',
  'use-effective-access': 'export const useEffectiveAccess=()=>({hasCapability:()=>true,isLoading:false,isError:false});',
  '@tanstack/react-router': 'import React from "react";export const useRouterState=()=>({pathname:"/",search:{}});export const Navigate=()=>null;export const Link=({children})=>React.createElement("a",null,children);',
  'app-sidebar': 'export const AppSidebar=()=>null;',
  'workspace-profile': 'export const WorkspaceProfile=()=>null;',
  'workspace-theme': 'import React from "react";export const WorkspaceThemeScope=({actions,children})=>React.createElement("div",null,actions,children);',
  'notification-centre': 'import React from "react";export const NotificationCentre=()=>React.createElement("button",{"aria-label":"Notifications"},"Notifications");',
};
const result = await build({ stdin: { contents: 'export {AppLayout} from "./src/components/app-layout";', resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', platform: 'node', packages: 'external', jsx: 'automatic', plugins: [{name:'layout-dependencies',setup(builder){
  builder.onResolve({filter:/.*/}, args => {
    const key = Object.keys(stubs).find(key => args.path === key || args.path.endsWith('/'+key));
    return key ? {path:key,namespace:'layout-stub'} : undefined;
  });
  builder.onLoad({filter:/.*/,namespace:'layout-stub'}, args => ({contents:stubs[args.path],loader:'js',resolveDir:process.cwd()}));
}}] });
await writeFile(file, result.outputFiles[0].text);
const { AppLayout } = await import(pathToFileURL(file));
after(async()=>{await unlink(file);await window.happyDOM.close();});

for (const [name, permissions, visible] of [
  ['role defaults', {data:{allowedMenuIds:null}}, true],
  ['explicitly empty grants', {data:{allowedMenuIds:[]}}, false],
  ['inventory grant', {data:{allowedMenuIds:['inventory-stock']}}, true],
  ['pending access', {isPending:true}, false],
  ['failed access', {isError:true}, false],
]) test(`notification access respects ${name}`, async()=>{
  globalThis.layoutPermissions = permissions;
  const el = document.createElement('div');document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async()=>root.render(React.createElement(AppLayout,null,'QA content')));
    assert.equal(!!el.querySelector('[aria-label="Notifications"]'),visible);
  } finally {await act(async()=>root.unmount());el.remove();}
});

import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../../..');
export const apiFixturePlugin={name:'phase7-isolated-api',setup(builder){
 builder.onResolve({filter:/^@microsoft\/signalr$/},()=>({path:'signal',namespace:'phase7-fixture'}));
 builder.onResolve({filter:/use-auth$/},()=>({path:'auth',namespace:'phase7-fixture'}));
 builder.onResolve({filter:/use-navigation-access$/},()=>({path:'navigation',namespace:'phase7-fixture'}));
 builder.onResolve({filter:/use-effective-access$/},()=>({path:'access',namespace:'phase7-fixture'}));
 builder.onResolve({filter:/^@tanstack\/react-router$/},()=>({path:'router',namespace:'phase7-fixture'}));
 builder.onLoad({filter:/^(signal|auth|navigation|access|router)$/,namespace:'phase7-fixture'},args=>({resolveDir:path.join(root,'tablo'),loader:'js',contents:({
 signal:'export const HubConnectionState={Connected:"Connected",Disconnected:"Disconnected"};export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {on(name,handler){if(globalThis.phase7HubHandlers)globalThis.phase7HubHandlers[name]=handler},off(){},onreconnected(handler){if(globalThis.phase7HubHandlers)globalThis.phase7HubHandlers.reconnected=handler},onreconnecting(){},onclose(){},start:async()=>{},stop:async()=>{},invoke:async(name)=>{globalThis.phase7HubCalls?.push(name)},state:"Connected"}}}',
 auth:'export const useAuth=()=>({user:{id:"qa-employee",role:"Admin",restaurantId:"11111111-1111-4111-8111-111111111111",restaurantName:"QA Riverside"},roles:["Admin"]});export const useCanPrintBills=()=>false;',
 navigation:'export const useNavigationAccess=()=>({data:{allowedMenuIds:null}});',
 access:'export const useEffectiveAccess=()=>({hasCapability:()=>true,isLoading:false,isError:false});',
 router:'export const useBlocker=options=>{globalThis.phase7Blocker=options;};import React from "react";export const useNavigate=()=>()=>{};export const Link=({to,search,children,...props})=>React.createElement("a",{...props,href:to},children);'
 })[args.path]}));
 builder.onResolve({filter:/apiClient(?:\.ts)?$/},()=>({path:'api',namespace:'phase7-fixture'}));
 builder.onLoad({filter:/.*/,namespace:'phase7-fixture'},()=>({contents:'export const apiDownloadBlob=()=>{throw new Error("No downloads in fixture");};export const API_BASE_URL="http://127.0.0.1:0/fixture-only";export const apiClient=(...args)=>globalThis.phase7Api(...args);export class ApiError extends Error {constructor(message,status){super(message);this.status=status;}}',loader:'js'}));
}};

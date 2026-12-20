import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { writeFile, unlink } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const file = path.resolve(`.notification-audio-${process.pid}.mjs`);
const built = await build({entryPoints:['src/lib/notification-audio.ts'],bundle:true,write:false,format:'esm',platform:'node'});
await writeFile(file,built.outputFiles[0].text);
after(()=>unlink(file));

test('audio survives route subscribers, resumes suspended playback, and respects zero volume',async()=>{
  const original = globalThis.AudioContext;
  let instances=0, notes=0, stateChanges=0, browserContext;
  globalThis.AudioContext=class {
    state='suspended';currentTime=0;destination={};
    constructor(){instances++;browserContext=this;}
    addEventListener(name,handler){this.changed=handler;}
    async resume(){this.state='running';this.changed();}
    createOscillator(){return {frequency:{value:0},connect(){},start(){notes++;},stop(){}};}
    createGain(){return {connect(){},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}};}
  };
  try {
    const audio=await import(pathToFileURL(file));
    assert.equal(await audio.playNotificationAudio('bell',40),false);
    const unsubscribe=audio.subscribeNotificationAudio(()=>stateChanges++);
    await audio.activateNotificationAudio();
    assert.equal(audio.notificationAudioState(),'running');
    assert.equal(await audio.playNotificationAudio('bell',40),true);
    unsubscribe(); // The old route leaves; the shared context remains available.
    const nextRoute=audio.subscribeNotificationAudio(()=>stateChanges++);
    assert.equal(audio.notificationAudioState(),'running');
    await audio.activateNotificationAudio();
    assert.equal(instances,1);
    browserContext.state='suspended';browserContext.changed();
    assert.equal(audio.notificationAudioState(),'suspended');
    assert.equal(await audio.playNotificationAudio('bell',40),false);
    await audio.activateNotificationAudio();
    assert.equal(audio.notificationAudioState(),'running');
    assert.equal(await audio.playNotificationAudio('chime',0),false);
    assert.equal(notes,1);
    assert.ok(stateChanges>0);
    nextRoute();
  } finally {globalThis.AudioContext=original;}
});

test('blocked browser playback returns a useful error without playing',async()=>{
  const original=globalThis.AudioContext;
  globalThis.AudioContext=class {
    state='suspended';addEventListener(){};async resume(){};
  };
  try {
    const audio=await import(pathToFileURL(file).href+'?blocked');
    await assert.rejects(audio.activateNotificationAudio(),/Enable alert sounds/);
    assert.equal(await audio.playNotificationAudio('bell',40),false);
  } finally {globalThis.AudioContext=original;}
});


test('provided ringtone loads once, plays at configured volume, avoids overlap and stops on mute',async()=>{
 const originalAudio=globalThis.AudioContext, originalFetch=globalThis.fetch;
 let downloads=0,decodes=0,starts=0,stops=0,lastGain,source;
 globalThis.fetch=async url=>{downloads++;assert.equal(url,"/audio/order-ringtone-v1.mp3");return {ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};};
 globalThis.AudioContext=class {
  state='suspended';currentTime=0;destination={};addEventListener(){}async resume(){this.state='running';}
  async decodeAudioData(){decodes++;return {duration:4.49};}
  createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(value){lastGain=value;}}};}
  createBufferSource(){source={connect(){},disconnect(){},start(){starts++;},stop(){stops++;this.onended?.();}};return source;}
 };
 try {
  const audio=await import(pathToFileURL(file).href+'?ringtone');
  await audio.activateNotificationAudio();
  await audio.playNotificationAudio('chime',40);
  await audio.playNotificationAudio('chime',40);
  assert.equal(starts,1);assert.equal(lastGain,0.4);
  source.onended();
  await audio.playNotificationAudio('chime',70);
  assert.equal(starts,2);assert.equal(lastGain,0.7);
  assert.equal(downloads,1);assert.equal(decodes,1);
  audio.stopNotificationAudio();assert.equal(stops,1);
  assert.equal(await audio.playNotificationAudio('chime',0),false);
 } finally {globalThis.AudioContext=originalAudio;globalThis.fetch=originalFetch;}
});

test('failed ringtone downloads can be retried',async()=>{
 const originalAudio=globalThis.AudioContext, originalFetch=globalThis.fetch;
 let downloads=0;
 globalThis.fetch=async()=>{downloads++;return {ok:false};};
 globalThis.AudioContext=class {state='running';addEventListener(){}async resume(){};};
 try {
  const audio=await import(pathToFileURL(file).href+'?retry');
  await audio.activateNotificationAudio();
  await assert.rejects(audio.playNotificationAudio('chime',40),/could not load/);
  await assert.rejects(audio.playNotificationAudio('chime',40),/could not load/);
  assert.equal(downloads,2);
 } finally {globalThis.AudioContext=originalAudio;globalThis.fetch=originalFetch;}
});

test('muting while the ringtone downloads cancels the pending playback',async()=>{
 const originalAudio=globalThis.AudioContext,originalFetch=globalThis.fetch;
 let complete;
 globalThis.fetch=()=>new Promise(resolve=>{complete=resolve;});
 globalThis.AudioContext=class {
  state='running';addEventListener(){}async resume(){}async decodeAudioData(){return {};}
  createBufferSource(){assert.fail('Muted download must not start playback');}
 };
 try {
  const audio=await import(pathToFileURL(file).href+'?cancel');
  await audio.activateNotificationAudio();
  const pending=audio.playNotificationAudio('chime',40);
  audio.stopNotificationAudio();
  complete({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)});
  assert.equal(await pending,false);
 } finally {globalThis.AudioContext=originalAudio;globalThis.fetch=originalFetch;}
});


test('school bell uses its own supplied file and can replace a playing order ringtone',async()=>{
 const originalAudio=globalThis.AudioContext,originalFetch=globalThis.fetch;
 const urls=[];let starts=0,stops=0;
 globalThis.fetch=async url=>{urls.push(url);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};};
 globalThis.AudioContext=class {
  state='running';currentTime=0;destination={};addEventListener(){}async resume(){}async decodeAudioData(){return {};}
  createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){}}};}
  createBufferSource(){return {connect(){},disconnect(){},start(){starts++;},stop(){stops++;this.onended?.();}};}
 };
 try {
  const audio=await import(pathToFileURL(file).href+'?school');
  await audio.activateNotificationAudio();
  await audio.playNotificationAudio('chime',40);
  await audio.playNotificationAudio('school-bell',40);
  assert.deepEqual(urls,['/audio/order-ringtone-v1.mp3','/audio/school-bell-v1.mp3']);
  assert.equal(starts,2);assert.equal(stops,1);
  audio.stopNotificationAudio();
  await audio.playNotificationAudio('school-bell',40);
  assert.equal(urls.length,2);assert.equal(starts,3);
 } finally {globalThis.AudioContext=originalAudio;globalThis.fetch=originalFetch;}
});

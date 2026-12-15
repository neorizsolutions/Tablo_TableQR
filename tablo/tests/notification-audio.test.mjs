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
    assert.equal(audio.playNotificationAudio('bell',40),false);
    const unsubscribe=audio.subscribeNotificationAudio(()=>stateChanges++);
    await audio.activateNotificationAudio();
    assert.equal(audio.notificationAudioState(),'running');
    assert.equal(audio.playNotificationAudio('bell',40),true);
    unsubscribe(); // The old route leaves; the shared context remains available.
    const nextRoute=audio.subscribeNotificationAudio(()=>stateChanges++);
    assert.equal(audio.notificationAudioState(),'running');
    await audio.activateNotificationAudio();
    assert.equal(instances,1);
    browserContext.state='suspended';browserContext.changed();
    assert.equal(audio.notificationAudioState(),'suspended');
    assert.equal(audio.playNotificationAudio('bell',40),false);
    await audio.activateNotificationAudio();
    assert.equal(audio.notificationAudioState(),'running');
    assert.equal(audio.playNotificationAudio('chime',0),false);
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
    assert.equal(audio.playNotificationAudio('bell',40),false);
  } finally {globalThis.AudioContext=original;}
});

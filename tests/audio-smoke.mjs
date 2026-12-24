// Node 22.7+ で node tests/audio-smoke.mjs。実ゲームのイベントを使い、Web Audio の予約を検査する。
// 波形とブラウザ固有の動作は別途試聴する。
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Audio} from '../src/audio/audio.js';
import {Game, STEP} from '../src/game/game.js';
import {findGroup} from '../src/game/puzzle.js';

let now=0, peak=0, maxAhead=0;
const live=new Set();
class Param {
  value=1;
  setValueAtTime(v,t) { assert(Number.isFinite(v+t)); this.value=v; }
  setTargetAtTime(v,t,d) { assert(d>0); this.setValueAtTime(v,t); }
  exponentialRampToValueAtTime(v,t) { assert(v>0); this.setValueAtTime(v,t); }
  cancelScheduledValues(t) { assert(t>=0); }
}
class Node {
  constructor() {
    for (const k of 'gain pan delayTime threshold knee ratio attack release playbackRate frequency Q'.split(' ')) this[k]=new Param();
  }
  connect(n) { assert(n); return n; }
  disconnect() {}
  start(t,offset=0) {
    assert(Number.isFinite(t+offset)); assert(t-now<=.181); assert(!live.has(this));
    if(this.buffer) assert(offset>=0 && offset<this.buffer.duration);
    maxAhead=Math.max(maxAhead,t-now);
    live.add(this);
  }
  stop(t) { assert(live.has(this)); this.end=t; }
}
class Context {
  state='running'; sampleRate=48000; destination=new Node();
  get currentTime(){return now;}
  createBuffer(){return {duration:1,getChannelData:()=>new Float32Array(48000)};}
  async decodeAudioData(b) {
    const bytes=new Uint8Array(b);
    if(bytes[0]===82) { assert.equal(bytes.length,190700); return {duration:2.979}; }
    assert.equal(bytes.length,801164); return {duration:40};
  }
}
for(const k of ['Gain','DynamicsCompressor','Delay','BiquadFilter','BufferSource','Oscillator','StereoPanner'])
  Context.prototype['create'+k]=()=>new Node();
globalThis.AudioContext=Context;
globalThis.fetch=async u=>({ok:true,arrayBuffer:async()=>new Uint8Array(await readFile(u)).buffer});
const doc=globalThis.document=new EventTarget();
const a=new Audio(); a.init(); a.init(); await a.ready;
assert(a.fx && a.music);
function frame(evs,st) {
  for(const s of live) if(s.end<=now){live.delete(s);s.onended?.();}
  a.onEvents(evs,st);
  peak=Math.max(peak,a.voices.size);
  assert(a.voices.size<=28 && a.pending.length<=48);
  now+=STEP;
}
const run={playing:true,day:1,own:{power:2},queueLv:0};
frame([{type:'dayStart'}],run);
for(let i=0;i<75;i++) frame([],run);
assert(a.track); assert.equal(a.voices.size,0);
frame([{type:'unknown'}],run); assert.equal(a.voices.size,0);
frame([{type:'sale',combo:2}],run); assert(a.pending.length);
frame([],{...run,playing:false}); assert(!a.track && !a.pending.length && !a.voices.size);
const pos=a.pos; frame([],run); assert(Math.abs(now-a.track.origin-STEP-pos)<.001);
a.muted=true; frame([{type:'siren',level:2}],run); assert(!a.track && !a.voices.size);
a.muted=false; frame([],run); assert(a.track);
doc.hidden=true; doc.dispatchEvent(new Event('visibilitychange')); assert(!a.track);
doc.hidden=false; frame([],run);
frame([{type:'siren',level:2,strong:false}],run);
for(let i=0;i<60;i++) frame([],run);
assert.equal(a.voices.size,0);
for(const type of ['match','boost','neko','slice']) {
  frame([{type,n:5,combo:3,kick:'player'}],run);
  assert.equal(a.when,now-STEP);
}
const events='match slice jelly jellyLand suckStart suckEnd thump sale thaw frozenDrop frost clink iceJelly iceSpill melt siren queueWarn spill aroma quota rankUp tick neko boost gacha place leave fail holdArm holdTake holdSwap stockSel stockFill stockTake tankFull full coin'.split(' ');
for(let i=0;i<90;i++)frame(events.map(type=>({type,n:7,x:128,level:type==='queueWarn'?1:3,t:i%5,big:true,rush:2,frozen:i%2===0,sec:i%2,on:true})),run);
assert.equal(peak,28); frame([{type:'overflow'},{type:'dayEnd',overflow:true}],{playing:false,day:1});
assert.equal(a.active,0);
a.silence();
const g=new Game(372); g.start();
const counts={};let start=now;
for(let i=0;i<5200&&g.state!=='result';i++) {
  if(i%165===0 && g.canAct()){
    let best=2,cell;
    for(let x=0;x<g.cols;x++) for(let y=0;y<g.rows;y++) {
      const n=findGroup(g,x,y).length;
      if(n>best && g.grid[x][y].off>=-4){best=n;cell=[x,y];}
    }
    if(cell)g.tapCell(...cell);
  }
  g.step(STEP);
  const ev=g.drainEvents(); for(const e of ev) counts[e.type]=(counts[e.type]||0)+1;
  frame(ev,{playing:g.state==='play',day:g.day,own:g.own,queueLv:g.queueLv,combo:g.combo,time:g.time});
}
assert.equal(g.state,'result'); assert(!a.track);
for(const k of ['match','slice','jelly','suckStart','sale','dayEnd'])assert(counts[k],k);
for(let i=0;i<60;i++)frame([],{playing:false,day:1});
assert.equal(live.size,0);
console.log({peak,maxAhead,daySeconds:now-start-1,counts});

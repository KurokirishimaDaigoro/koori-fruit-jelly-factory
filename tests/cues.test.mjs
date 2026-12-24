import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../src/render/render.js';
import { Audio } from '../src/audio/audio.js';

const render = () => Object.assign(Object.create(Renderer.prototype), { t: 0 });
const game = {
  state: 'play', S: { cap: 10 }, rankIndex: () => 0,
  jelly: [{ vol: 9 }, { ice: true, vol: 10 }]
};

test('ゼリー満杯でも行列のサイレンと閉店イベントを複製しない', () => {
  const r = render();
  const full = { ...game, jelly: [{ vol: 10 }] };
  assert.deepEqual(r.cues(full, []), []);
  for (const type of ['siren', 'overflow']) {
    const events = [{type, level: 3}];
    assert.deepEqual(r.cues(full, events), events);
  }
});

test('販売による昇格を一度だけ通知し、元のイベントは保持', () => {
  const r = render();
  r.cues(game, []);
  const sale = Object.freeze([{ type: 'sale' }]);
  const next = { ...game, rankIndex: () => 1 };
  assert.equal(r.cues(next, sale)[1].type, 'rankUp');
  assert.deepEqual(r.cues(next, sale), sale);
});

test('警告と昇格は既存のミュートに従う', () => {
  const audio = new Audio();
  // 音の出口は偽物（音量のつまみだけ）。鳴らす指示の数だけを見る
  const knob = () => ({ gain: { setTargetAtTime() {} } });
  audio.AC = { currentTime: 0 }; audio.master = knob(); audio.duck = knob(); audio.bus = audio.until.map(knob);
  const tones = [];
  audio.tone = (...args) => tones.push(args); audio.noise = audio.sample = () => {};
  const cues = [{ type:'siren', level: 2 }, { type:'rankUp' }];
  audio.muted = true;
  audio.onEvents(cues);
  assert.equal(tones.length, 0);
  audio.muted = false;
  audio.onEvents(cues);
  assert.equal(tones.length, 8);
});

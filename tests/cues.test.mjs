import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../src/render/render.js';
import { Audio } from '../src/audio/audio.js';

const render = () => Object.assign(Object.create(Renderer.prototype), { t: 0 });
const game = {
  state: 'play', S: { cap: 10 }, rankIndex: () => 0,
  jelly: [{ vol: 9 }, { ice: true, vol: 10 }]
};

test('氷を除き9割を超えたら警告。ポーズ中は鳴らさず、解消で解除', () => {
  const r = render();
  const full = { ...game, jelly: [{ vol: 9.5 }] };
  assert.deepEqual(r.cues(game, []), []);
  assert.deepEqual(r.cues(full, [], true), []);
  assert.deepEqual(r.cues(full, []), [{ type: 'overflow' }]);
  assert.deepEqual(r.cues(full, []), []);
  r.t = 2;
  assert.equal(r.cues(full, []).length, 1);
  r.cues(game, []);
  assert.equal(r.danger, false);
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
  audio.AC = {};
  const tones = [];
  audio.tone = (...args) => tones.push(args);
  const cues = [{ type:'overflow' }, { type:'rankUp' }];
  audio.muted = true;
  audio.onEvents(cues);
  assert.equal(tones.length, 0);
  audio.muted = false;
  audio.onEvents(cues);
  assert.equal(tones.length, 8);
});

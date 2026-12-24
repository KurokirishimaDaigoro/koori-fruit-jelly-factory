// 起動・入力・HUD・モーダル・ループ。ゲームの中身は src/game、見た目は src/render、音は src/audio。
import { CFG, CATN, FRUITS } from './game/config.js';
import { Game, STEP } from './game/game.js';
import { hardness } from './game/factory.js';
import { Renderer } from './render/render.js';
import { Audio } from './audio/audio.js';

const $ = id => document.getElementById(id);
const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 保存できない環境では無視 */ } };
const load = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };

const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? +params.get('seed') : undefined;
const SPEED = Math.max(1, Math.min(16, +params.get('speed') || 1)); // 確認用の早送り（?speed=4）。固定刻みの回数を増やすだけなので結果は同じ
let tutDone = load('kfj_tut') === '1' || params.has('notut');
const newGame = () => new Game(seed, { tutorial: !tutDone, tips: true });
let g = newGame();
const R = new Renderer($('cv'));
const A = new Audio();
A.muted = load('kfj_mute') === '1';
R.optShake = load('kfj_shake') !== '0';
const readBest = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 && n <= 1e9 ? n : 0; }; // 壊れた値（文字・負・無限大・桁あふれ）は 0
let best = readBest(load('kfj_best'));
let modalOpen = false, resultShown = false;
globalThis.__kfj = { get g() { return g; }, R, A, CFG }; // デバッグ・自動テスト用

// ---------- モーダル ----------
function openModal(html) { $('mCard').innerHTML = html; $('modal').hidden = false; modalOpen = true; }
function closeModal() { $('modal').hidden = true; modalOpen = false; }
const partHTML = (p, tag, i) => `<${tag} class="part r-${p.rar}"${tag === 'button' ? ` type="button" data-i="${i}"` : ''}><span class="rar">${p.rar}</span><b>${p.name}${CATN[p.cat] ? `<em class="cat">${CATN[p.cat]}</em>` : ''}${g.synBoost(p) > 1 ? `<em class="cat">出やすさ×${g.synBoost(p).toFixed(1)}</em>` : ''}</b><small>${p.desc}</small></${tag}>`;
const statLine = () => { const S = g.S; return `ベルト ×${S.belt.toFixed(1)}　威力 ×${S.power.toFixed(1)}　回転 ×${S.rpm.toFixed(2)}　値段 ×${S.price.toFixed(2)}　ゼリー受け ${S.cap / CFG.cup.size}杯　吸引 Lv${S.pump}　かたさ ×${hardness(g).toFixed(2)}`; };
const HOW = `<ul class="how">
  <li><i>上</i><span><b>同じフルーツを3こ以上</b>つながった所でタップ。${CFG.puzzle.bigMatch}こ以上のまとめ消しは1こおまけ＋全解凍。<b>凍ったピース</b>はとなりでマッチすると解凍、直接タップで氷のまま工場へ。</span></li>
  <li><i>中</i><span>カッターとミキサーでつぶすと、<b>味ごとの色のゼリー</b>になって下へ落ちます。<b>タップやなぞりでも切れます</b>。凍ったフルーツは氷ゼリーに。</span></li>
  <li><i>下</i><span>お客さんのコップが<b>Tシャツの味のゼリーだけ</b>を自動で吸い、満ちたら売れます。<b>お客さんをタップすると吸引ブースト</b>。氷が2〜4割だとボーナス、間をあけずに売れると「れんぞく販売」。</span></li>
</ul>`;

function showTitle() {
  openModal(`<canvas id="hero" width="560" height="272" aria-hidden="true"></canvas><h1>こおりフルーツ工場<br><span>ゼリー版</span></h1>
    <p>そろえて、切って、ぷるぷるゼリーに。<br>お客さんが欲しい味だけ吸っていく。</p>
    ${best ? `<p>ベストスコア <b>${best}</b></p>` : ''}
    <button class="big" id="mGo" type="button">開店する</button>
    <details><summary>あそびかたを見る</summary>${HOW}</details>`);
  R.titleArt($('hero'));
  $('mGo').onclick = () => { A.init(); closeModal(); g.start(); };
}
function showMenu() {
  const dbg = location.hash === '#debug' ? `<p><button class="ghost" data-d="coin" type="button">+200コイン</button><button class="ghost" data-d="time" type="button">のこり11秒</button><button class="ghost" data-d="quota" type="button">ノルマ達成</button></p>` : '';
  openModal(`<h2>ひとやすみ</h2><p>${g.day}日目・これまでに <b>${g.cups}杯</b> 販売</p>${rankHTML()}
    <button class="ghost" id="oSnd" type="button"></button><button class="ghost" id="oShk" type="button"></button>${dbg}
    <details><summary>あそびかた</summary>${HOW}</details>
    <button class="big" id="mGo" type="button">つづける</button>`);
  const lab = () => { $('oSnd').textContent = 'サウンド：' + (A.muted ? 'OFF' : 'ON'); $('oShk').textContent = '画面のゆれ：' + (R.optShake ? 'ON' : 'OFF'); };
  lab();
  $('oSnd').onclick = () => { A.muted = !A.muted; save('kfj_mute', A.muted ? '1' : ''); lab(); };
  $('oShk').onclick = () => { R.optShake = !R.optShake; save('kfj_shake', R.optShake ? '' : '0'); lab(); };
  $('mCard').querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const d = b.dataset.d; if (d === 'coin') g.coins += 200; else if (d === 'time') g.time = Math.min(g.time, 11); else g.earned = Math.max(g.earned, g.quota); hud(); });
  $('mGo').onclick = () => closeModal();
}
const rankHTML = () => `<p class="rank">${g.rankName()}</p>` + (g.rankNext() ? `<p class="stat">次のランクまで あと ${g.rankNext()} 杯</p>` : '');
function showResult() {
  if (g.cleared && !g.choices) return; // ごほうびは選択ずみ（カッターの置き場所を選んでいる途中など）
  if (g.cleared) {
    openModal(`<h2>${g.day}日目 クリア！</h2><p>今日は <b>${g.dayCups}杯</b> 売って、売上 <b>${g.earned}</b>（ノルマ ${g.quota}）${g.festBonus ? `<br>おまつりボーナス <b>+${g.festBonus}コイン</b>` : ''}</p>${rankHTML()}
      <p>ごほうびのパーツを1つ選べます</p><div class="parts">${g.choices.map((p, i) => partHTML(p, 'button', i)).join('')}</div>`);
    $('mCard').querySelectorAll('button.part').forEach(b => b.onclick = () => { closeModal(); g.chooseReward(+b.dataset.i); placeBar(); });
  } else {
    if (g.score > best) { best = g.score; save('kfj_best', String(best)); }
    openModal(`${g.overflowed ? `<h2>行列があふれて閉店…</h2><p>${g.day}日目：のこり ${Math.ceil(g.time)}秒で お客さんが ${g.queueCap()}人をこえた<br>売上 <b>${g.earned}</b> / ノルマ ${g.quota}</p>` : `<h2>あと ${g.quota - g.earned} で閉店…</h2><p>${g.day}日目：売上 <b>${g.earned}</b> / ノルマ ${g.quota}</p>`}${rankHTML()}
      <p>スコア <b>${g.score}</b>（ベスト ${best}）</p>
      <button class="big" id="mRetry" type="button">${g.day}日目 をもう一度</button><p class="stat">パーツとコインはそのまま。ノルマとお客さんの数を少しおまけします</p>
      <button class="ghost" id="mRe" type="button">1日目 からはじめる</button>`);
    $('mRetry').onclick = () => { closeModal(); g.retryDay(); };
    $('mRe').onclick = () => { closeModal(); g = newGame(); g.start(); };
  }
}
function showGacha(p) {
  openModal(`<h2>パーツガチャ</h2><div class="parts">${partHTML(p, 'div')}</div><p class="stat">${statLine()}</p>
    <button class="big" id="mOk" type="button">${p.cut ? 'スロットに置く' : '工場にとりつける'}</button>`);
  $('mOk').onclick = () => { closeModal(); g.takePart(p); placeBar(); };
}
function placeBar() {
  $('placeBar').hidden = !g.pending;
  if (g.pending) $('placeTxt').textContent = '「' + g.pending.name + '」を置くカッター位置をタップ（置きかえもOK）';
}

// ---------- ホールド枠・ゼリーカップ ----------
let toolHTML = '';
function renderTools() {
  let h = '';
  if (g.hold.length) h += '<span>ホールド</span>' + g.hold.map((b, i) => { const a = g.holdArm === i;
    return `<button type="button" class="tool${b ? ' full' : ''}${a ? ' arm' : ''}" data-k="h" data-i="${i}">${a ? (b ? '入れかえるピースをタップ' : '抜き取るピースをタップ') : b ? `<i style="background:${FRUITS[b.t].color}"></i>${FRUITS[b.t].name}${b.frozen ? ' 氷' : ''}` : '空き'}</button>`; }).join('');
  if (g.stocks.length) h += '<span>カップ</span>' + g.stocks.map((b, i) => { const a = g.stockSel === i;
    return `<button type="button" class="tool${b ? ' full' : ''}${a ? ' arm' : ''}" data-k="s" data-i="${i}">${a ? (CFG.stock.auto && CFG.stock.auto.on ? 'お客さんをタップ（とっておく）' : 'お客さんをタップ') : b ? `<i style="background:rgb(${FRUITS[b.t].jelly})"></i>${FRUITS[b.t].name}${b.ice > 0 ? ' 氷' : ''}${g.stockReach && g.stockReach[i] ? ' ←取りに来た' : ''}` : '空カップ'}</button>`; }).join('');
  if (h !== toolHTML) { toolHTML = h; $('toolRow').innerHTML = h; $('toolRow').hidden = !h; }
}
$('toolRow').addEventListener('click', e => {
  const b = e.target.closest('button.tool'); if (!b || modalOpen) return; A.init();
  if (b.dataset.k === 'h') g.armHold(+b.dataset.i); else g.tapStock(+b.dataset.i);
  renderTools();
});

// ---------- HUD ----------
function hud() {
  renderTools();
  $('hDay').textContent = g.day; $('hCoin').textContent = g.coins;
  const can = g.coins >= g.gachaCost, gb = $('bGacha');
  gb.classList.toggle('can', can && g.state === 'play' && !modalOpen);
  $('hGl').textContent = can ? 'パーツガチャ' : 'ガチャまで あと'; $('hCost').textContent = can ? g.gachaCost : g.gachaCost - g.coins;
  const met = g.earned >= g.quota;
  $('hQ').textContent = met ? 'ノルマ達成！ ' + g.earned + ' / ' + g.quota : '売上 ' + g.earned + ' / ' + g.quota + '（あと' + Math.max(0, g.quota - g.earned) + '）';
  $('hQfill').style.width = Math.min(100, g.earned / g.quota * 100) + '%'; $('hQfill').classList.toggle('met', met);
  $('hTime').textContent = Math.ceil(g.time);
  const tm = $('timer'); tm.style.setProperty('--p', (g.time / CFG.dayLen).toFixed(3));
  tm.classList.toggle('mid', g.time <= 30 && g.time > 10); tm.classList.toggle('alarm', g.time <= 10 && g.state === 'play' && !met);
}

// ---------- 入力 ----------
const cv = $('cv'); let swipe = null;
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); A.init();
  if (modalOpen) return;
  const { x, y } = R.toLogical(e.clientX, e.clientY), L = g.L;
  if (g.pending) {
    for (let i = 0; i < g.slots.length; i++) { const s = L.slots[i]; if (Math.abs(x - s.x) < 22 && y > s.y - 58 && y < s.y + 16) { g.placePending(i); placeBar(); return; } }
    return;
  }
  if (g.state !== 'play') return;
  if (y < L.pH) {
    const cx = Math.floor((x - L.gx) / L.cell), cy = Math.floor((y - L.gy) / L.cell);
    if (cx >= 0 && cy >= 0 && cx < g.cols && cy < g.rows) g.tapCell(cx, cy);
  } else if (x >= L.neko.hit.x0 && y >= L.neko.hit.y0) { // まねきねこ（客より先に判定）
    g.nekoTap();
  } else if (y > L.sy) {
    let bi = 0, bd = 1e9; for (let i = 0; i < g.cust.length; i++) { const d = Math.abs(x - L.seatX(i)); if (d < bd) { bd = d; bi = i; } }
    if (bd < 360 * L.seatSp * 0.55) g.tapCustomer(bi);
  } else {
    swipe = { x, y, hit: new Set() }; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 古いブラウザ */ }
    g.cut(x, y, x, y, swipe.hit);
  }
});
cv.addEventListener('pointermove', e => {
  if (!swipe) return; const { x, y } = R.toLogical(e.clientX, e.clientY);
  if (Math.hypot(x - swipe.x, y - swipe.y) < 4) return;
  R.trail(swipe.x, swipe.y, x, y); g.cut(swipe.x, swipe.y, x, y, swipe.hit); swipe.x = x; swipe.y = y;
});
const endSwipe = () => { swipe = null; };
cv.addEventListener('pointerup', endSwipe); cv.addEventListener('pointercancel', endSwipe);
$('bGacha').onclick = () => { A.init(); if (modalOpen) return; const p = g.buyGacha(); if (p) showGacha(p); hud(); };
$('bSell').onclick = () => { g.sellPending(); placeBar(); hud(); };
$('bMenu').onclick = () => { A.init(); if (!modalOpen && g.state === 'play' && !g.pending) showMenu(); };
document.addEventListener('visibilitychange', () => { if (document.hidden && g.state === 'play' && !modalOpen && !g.pending) showMenu(); });

// ---------- ループ ----------
let last = 0, acc = 0, hudT = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
  if (!modalOpen) { acc += dt * SPEED; let n = 0; const max = 4 * SPEED; while (acc >= STEP && n < max) { g.step(STEP); acc -= STEP; n++; } if (n === max) acc = 0; }
  const evs = R.cues(g, g.drainEvents()); R.onEvents(g, evs);
  A.onEvents(evs, { playing: !modalOpen && g.state === 'play', time: g.time, day: g.day, fest: g.fest, queueLv: g.queueLv || 0, combo: g.combo, own: g.own }); // 2つめは「続く音」用の状態（docs/SOUND-BRIEF.md）。今の audio.js は使っていない
  // 仮: 受け口からあふれて残り時間が減ったら、時計の数字を跳ねさせる（仕上げは Codex）
  // 時間の減らないあふれ（持ち越し・戻り）では跳ねない
  if (evs.some(e => e.type === 'spill' && e.sec > 0.005)) { const tm = $('timer'); tm.classList.remove('hit'); void tm.offsetWidth; tm.classList.add('hit'); $('hTime').textContent = Math.ceil(g.time); }
  if (!tutDone && evs.some(e => e.type === 'tutDone')) { tutDone = true; save('kfj_tut', '1'); }
  R.update(dt * SPEED); R.draw(g);
  // 結果画面は「result に入ったとき」1回だけ出す。カッター報酬の配置中（state は result のまま）に出し直さない
  if (g.state !== 'result') resultShown = false;
  else if (!resultShown && !modalOpen && !g.pending) { resultShown = true; showResult(); }
  hudT -= dt; if (hudT <= 0) { hud(); hudT = 0.1; }
  requestAnimationFrame(frame);
}
const onResize = () => R.resize();
addEventListener('resize', onResize);
if (globalThis.ResizeObserver) new ResizeObserver(onResize).observe($('stage'));
hud();
if (params.has('autostart')) g.start(); else showTitle();
requestAnimationFrame(frame);

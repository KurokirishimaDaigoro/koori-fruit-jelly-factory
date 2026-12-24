// 描画（フルーツ工場とゼリーのお店）
// ゲーム状態 g を読むだけで書き換えない。演出用の粒子などはこのファイル内の fx に持つ。
import { FRUITS, CFG } from '../game/config.js';
import { tankFlavorVol, brimY, aromaFrom, bowl, levelY, rushMul } from '../game/tank.js';
import { clamp } from '../game/rng.js';

const INK = '#45213b', CREAM = '#fff3d9', STEEL = '#9fb4c0', COIN = '#ffcf3f', MINT = '#7ee0c3', BERRY = '#ff5c7a';
const FONT = '"Zen Maru Gothic","Hiragino Maru Gothic ProN","Yu Gothic",sans-serif';
const DFONT = '"Mochiy Pop One","Hiragino Maru Gothic ProN","Yu Gothic",sans-serif';
const rgb = (a, al = 1) => `rgba(${a[0]},${a[1]},${a[2]},${al})`;
const SKIN = ['#f6cfa8', '#e9b88a', '#c98f62', '#fbdcc0'], HAIR = ['#2b2230', '#5a3a22', '#8a5a2b', '#c9a24a', '#33415c'];

export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d');
    this.fx = []; this.texts = []; this.shake = 0; this.banner = null; this.t = 0;
    this.reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;
    this.optShake = true;
    this.resize();
  }
  resize() {
    const r = this.cv.parentElement.getBoundingClientRect();
    this.dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.cw = Math.max(200, r.width); this.ch = Math.max(300, r.height);
    this.cv.width = Math.round(this.cw * this.dpr); this.cv.height = Math.round(this.ch * this.dpr);
    this.cv.style.width = this.cw + 'px'; this.cv.style.height = this.ch + 'px';
    this.scale = Math.min(this.cw / 360, this.ch / 640);
    this.ox = (this.cw - 360 * this.scale) / 2; this.oy = 0; // 上に寄せる（余りは下）
  }
  // 画面座標 → 論理座標
  toLogical(cx, cy) { const r = this.cv.getBoundingClientRect(); return { x: (cx - r.left - this.ox) / this.scale, y: (cy - r.top - this.oy) / this.scale }; }

  // ---------- 出来事 → 演出 ----------
  // 音と描画に同じフレームで渡す。ゲーム側のイベント列は変更しない。
  cues(g, evs) {
    const cues = evs.slice();
    const rank = g.rankIndex();
    if (rank > this.rank && evs.some(e => e.type === 'sale')) cues.push({type:'rankUp'});
    this.rank = rank;
    return cues;
  }

  onEvents(g, evs) {
    for (const e of evs) {
      const F = FRUITS[e.t];
      switch (e.type) {
        case 'match':
          for (const c of e.cells) this.burst(c.x, c.y, F.color, 5, 110, 'drop');
          this.fx.push({ type: 'ring', x: e.x, y: e.y, life: 0.35, max: 0.35, col: F.color, s: g.L.cell });
          if (e.big) { this.text(e.x, e.y, e.n + 'こ まとめ消し！', CREAM, 15); if (e.thawAll) this.text(e.x, e.y + 20, 'ぜんぶ解凍！', '#bfeaff', 13); this.kick(1.8); }
          else this.kick(0.9);
          break;
        case 'thaw': this.burst(e.x, e.y, '#e8f7ff', 9, 120, 'shard'); break;
        case 'frozenDrop': this.burst(e.x, e.y, '#dff3ff', 8, 90, 'shard'); break;
        case 'frost': this.burst(e.x, e.y, '#dff3ff', 4, 50, 'spark'); break;
        case 'slice':
          if (e.frozen) { this.burst(e.x, e.y, '#e4f5ff', 12, 170, 'shard'); this.burst(e.x, e.y - 4, '#fff', 6, 70, 'spark'); }
          else { this.burst(e.x, e.y, rgb(F.jelly), 12, 150, 'drop'); }
          this.fx.push({ type: 'hit', x: e.x, y: e.y, s: e.r * 1.2, a: 0.4, life: 0.12, max: 0.12, col: e.frozen ? '#bfeaff' : rgb(F.jelly) });
          this.kick(e.frozen ? 2.2 : 1.4);
          break;
        case 'thump': this.burst(e.x, e.y, e.frozen ? '#e4f5ff' : F.color, 2, 90, 'drop'); break;
        case 'clink': this.burst(e.x, e.y, '#fff', 3, 60, 'spark'); break;
        case 'jelly': case 'iceJelly':
          this.burst(e.x, e.y, e.type === 'jelly' ? rgb(F.jelly) : '#d8f3ff', 7, 130, 'drop');
          this.fx.push({ type: 'ring', x: e.x, y: e.y, life: 0.3, max: 0.3, col: e.type === 'jelly' ? rgb(F.jelly) : '#d8f3ff', s: 30 });
          this.kick(0.8);
          break;
        case 'jellyLand': case 'suckStart':
          this.burst(e.x,e.y,'#ffa627',4,80,'spark');
          break;
        case 'stockTake': this.burst(e.x, e.y, rgb(FRUITS[e.t].jelly), 10, 120, 'drop'); this.text(e.x, e.y - 46, 'カップを持っていった！', COIN, 10); break; // 仮（CFG.stock.auto）
        case 'sale': {
          const y = e.from === 'queue' ? e.y - 12 : g.L.ty1 - 10; // 行列のお客さんがカップを持っていったときは、そのマスの上に
          this.text(e.x, y, '+' + e.price, COIN, 19);
          if (e.combo >= 1) this.text(e.x, y - 40, 'れんぞく ×' + (1 + Math.min(CFG.price.comboMax, CFG.price.comboStep * e.combo)).toFixed(1), MINT, 12);
          if (e.rush > 1) this.text(e.x, y - 56, '行列ボーナス ×' + e.rush.toFixed(1), COIN, 12); // 仮（Opus）: 呼び込みベルの行列ボーナス。仕上げは Codex
          if (e.tier === 2) this.text(e.x, y - 22, '氷ちょうどいい！', '#bfeaff', 12);
          else if (e.tier === -1) this.text(e.x, y - 22, '氷おおすぎ…', STEEL, 12);
          const level = Math.min(4,e.combo);
          this.burst(e.x,y,COIN,6+level*2,100,'spark');
          if (!this.reduce) for(let i=0;i<=level;i++) {
            this.fx.push({type:'coin',x:e.x+18,y,life:.58,max:.58,dx:12*(i-level/2),height:38+i*6});
          }
          break;
        }
        case 'leave': this.text(e.x, g.L.cy + 30, 'まてない…', STEEL, 12); break;
        case 'boost': this.fx.push({ type: 'ring', x: e.x, y: g.L.ty1, life: 0.35, max: 0.35, col: MINT, s: 40 }); break;
        case 'full': this.text(180, g.L.fy + 40, '工場がいっぱい！', BERRY, 14); break;
        // 仮: 受け口からあふれた（CFG.tank.spill）。行列の赤・サイレンとは別。減った秒は 0.4 秒ぶんまとめて1つの文字に
        case 'spill': {
          this.burst(e.x, e.y, rgb(F.jelly), 5, 110, 'drop'); // いちばん上にあったゼリーがあふれて消えた場所
          if (!(e.sec > 0.005)) break; // 時間の減らないあふれ（持ち越し・戻り）は、こぼれる絵だけ。「−0.0秒」は出さない
          const now = this.t; if (this.spillTxt && now - this.spillTxt.at < 0.4) { this.spillTxt.sec += e.sec; this.spillTxt.o.s = '−' + this.spillTxt.sec.toFixed(1) + '秒'; this.spillTxt.o.life = 1.1; }
          else { this.text(318, 14, '−' + e.sec.toFixed(1) + '秒', BERRY, 15); /* 時計（右上）のすぐ下 */ this.spillTxt = { at: now, sec: e.sec, o: this.texts[this.texts.length - 1] }; }
          this.kick(0.6); break;
        }
        // 仮: いい匂い（ギリギリ）に入った／外れた
        case 'aroma': this.text(150, g.L.ty0 - 22, e.on ? 'いい匂い♪ お客さんが来る' : '匂いがうすれた', e.on ? COIN : STEEL, e.on ? 13 : 11); break;
        case 'rankUp':
          this.banner = {s:'ランクアップ！', t:1.9, col:CREAM};
          this.burst(180,g.L.fy+80,BERRY,30,240,'shard');
          break;
        case 'quota':
          for (const x of [80,280]) this.burst(x,g.L.fy+90,COIN,20,200,'shard');
          this.banner = { s: 'ノルマ達成！', t: 1.6, col: COIN }; break;
        case 'last10': this.banner = { s: e.met ? 'のこり10秒' : 'のこり10秒！', t: 1.6, col: e.met ? COIN : BERRY }; break;
        case 'dayStart': this.banner = { s: e.day + '日目' + (e.retry ? ' もう一度！' : e.fest ? ' おまつり！' : ' 開店！'), t: 1.8, col: e.fest ? COIN : CREAM };
          if (e.note) this.texts.push({ x: 180, y: g.L.fy + g.L.fH * 0.5, s: e.note, col: e.fest ? COIN : STEEL, size: 13, life: 2.6 }); break; // 仮: 開店のひとこと
        case 'dayEnd': this.banner = e.overflow ? { s: 'あふれた…', t: 0.9, col: BERRY } : { s: e.cleared ? 'そこまで！' : 'そこまで…', t: 0.9, col: e.cleared ? COIN : STEEL }; this.kick(2.6); break;
        case 'queueWarn': if (e.level >= 2) this.kick(1.2); break; // 仮: 段階が上がった瞬間に小さくゆらす（文字は drawQueueAlarm）
        case 'place': this.burst(e.x, e.y - 20, MINT, 8, 90, 'spark'); break;
        case 'neko': { const n = g.L.neko; if (e.combo >= CFG.neko.minCombo) this.text(n.x - 6 + (Math.random() * 12 - 6), n.y - 34, '♪', e.combo >= 8 ? '#ff9fb3' : COIN, 12); break; }
        case 'melt': this.burst(e.x, e.y, '#e4f5ff', 4, 50, 'spark'); break;
        case 'holdTake': this.burst(e.x, e.y, e.frozen ? '#dff3ff' : F.color, 6, 80, e.frozen ? 'shard' : 'drop'); this.text(e.x, e.y, 'ホールド', MINT, 13); break;
        case 'holdSwap': this.burst(e.x, e.y, MINT, 6, 70, 'spark'); break;
        case 'stockFill': this.text(180, g.L.ty0 + 16, F.name + 'をカップに！', MINT, 13); break;
        case 'stockShort': this.text(180, g.L.ty0 + 16, 'ゼリーがたりない', STEEL, 12); break;
      }
    }
  }
  burst(x, y, col, n, sp, type) {
    if (this.fx.length > 320) return;
    for (let i = 0; i < n; i++) { const l = 0.3 + Math.random() * 0.45; this.fx.push({ type, x, y, vx: (Math.random() * 2 - 1) * sp, vy: (Math.random() * 2 - 1.3) * sp * 0.8, life: l, max: l, col, s: 1.5 + Math.random() * 2, a: Math.random() * 6.28 }); }
  }
  text(x, y, s, col, size) { this.texts.push({ x: clamp(x, 40, 320), y, s, col, size, life: 1.1 }); }
  kick(a) { if (this.reduce || !this.optShake) return; if (a > this.shake) this.shake = a; }
  update(dt) {
    this.t += dt;
    for (const p of this.fx) {
      p.life -= dt;
      if (p.type === 'drop' || p.type === 'shard') { p.vy += 620 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += dt * 8; }
      else if (p.type === 'spark') { p.x += p.vx * dt * 0.4; p.y += p.vy * dt * 0.4; }
    }
    this.fx = this.fx.filter(p => p.life > 0);
    for (const t of this.texts) { t.life -= dt; t.y -= 26 * dt; } this.texts = this.texts.filter(t => t.life > 0);
    if (this.banner) { this.banner.t -= dt; if (this.banner.t <= 0) this.banner = null; }
    this.shake = Math.max(0, this.shake - dt * 14);
  }

  // ---------- 描画 ----------
  draw(g) {
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.cw, this.ch);
    const s = this.scale * this.dpr;
    let sx = 0, sy = 0;
    if (this.shake > 0) { const ph = this.t * 70; sy = Math.sin(ph) * this.shake; if (this.shake >= 1.6) sx = Math.cos(ph * 1.3) * this.shake * 0.7; }
    c.setTransform(s, 0, 0, s, (this.ox + sx * this.scale) * this.dpr, (this.oy + sy * this.scale) * this.dpr);
    c.save(); c.beginPath(); c.rect(0, 0, 360, 640); c.clip();
    c.drawImage(this.interior(g.L),0,0,360,640);
    c.save(); c.beginPath(); c.rect(0,g.L.fy,360,g.L.fH); c.clip();
    this.drawFactory(g); c.restore();
    this.drawPuzzle(g); this.drawShop(g);
    this.drawLast10(g);
    this.drawFx(g);
    this.drawQueueAlarm(g);
    c.restore();
  }

  titleArt(canvas) {
    const art = Object.create(this);
    const c = art.c = canvas.getContext('2d');
    c.scale(2, 2);
    c.fillStyle = '#e9969355';
    ell(c, 140, 119, 114, 12); c.fill();
    art.drawFruit(0, 60, 85, 38, -0.32);
    art.drawFruit(1, 218, 84, 35, 0.26);
    art.jellyBlob(140, 67, 55, '#ff5081', false, .1, 0, 0);
    for (const [x,y,r] of [[36,28,10],[78,14,5],[220,21,9],[263,56,5]]) {
      c.fillStyle = '#ffbd23'; c.beginPath();
      for (let i=0;i<8;i++) {
        const a=i*Math.PI/4, d=i%2?r*.35:r;
        c.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d*1.3);
      }
      c.fill();
    }
  }

  drawFruit(t, x, y, r, rot) {
    this.sprites ??= [];
    if (!this.sprites[t]) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 192;
      const ctx = tile.getContext('2d');
      ctx.translate(96,96); ctx.scale(75,75);
      this.paintFruit(ctx,t);
      this.sprites[t] = tile;
    }
    const c = this.c, d = r*1.28;
    c.save(); c.translate(x,y); c.rotate(rot || 0);
    c.imageSmoothingQuality = "high"; c.drawImage(this.sprites[t],-d,-d,2*d,2*d);
    c.restore();
  }

  paintFruit(c,t) {
    const f = FRUITS[t];
    const glaze = c.createRadialGradient(-.36,-.48,.05,0,0,1);
    glaze.addColorStop(0,'#fff8'); glaze.addColorStop(.47,'#fff0');
    glaze.addColorStop(.84,'#7b12352b'); glaze.addColorStop(1,'#70112d66');
    const fill = () => {
      c.lineWidth=.065; c.strokeStyle='#70204799'; c.stroke();
      c.fillStyle=f.color; c.fill(); c.fillStyle=glaze; c.fill();
    };
    if (t === 0) {
      c.beginPath(); c.moveTo(0, 1); c.bezierCurveTo(-1.3, 0.25, -1.08, -0.86, 0, -0.7); c.bezierCurveTo(1.08, -0.86, 1.3, 0.25, 0, 1); fill();
      c.fillStyle = '#ffe9a8'; for (const [a, b] of [[-0.42, -0.05], [0.05, -0.25], [0.48, 0], [-0.12, 0.32], [0.26, 0.42], [-0.02, 0.68]]) { ell(c, a, b, 0.06, 0.09); c.fill(); }
      c.fillStyle = '#43a857'; c.beginPath(); c.moveTo(-0.66, -0.68); c.lineTo(-0.3, -0.84); c.lineTo(0, -1.08); c.lineTo(0.3, -0.84); c.lineTo(0.66, -0.68); c.lineTo(0.3, -0.5); c.lineTo(0, -0.62); c.lineTo(-0.3, -0.5); c.closePath(); c.fill();
    } else if (t === 1) {
      ell(c, 0, 0, 0.96, 0.96); fill();
      c.fillStyle = '#43a857'; ell(c, 0.22, -0.92, 0.3, 0.13, -0.5); c.fill(); c.fillStyle = '#6b4a2b'; ell(c, 0, -0.9, 0.08, 0.08); c.fill();
    } else if (t === 2) {
      ell(c, 0, 0.04, 0.96, 0.94); fill(); c.save(); c.clip();
      c.strokeStyle = 'rgba(240,255,215,.5)'; c.lineWidth = 0.07; ell(c, 0, 0, 0.42, 1.1); c.stroke(); ell(c, 0, 0, 1.2, 0.36); c.stroke(); ell(c, 0, 0, 0.85, 1.2); c.stroke(); c.restore();
      c.strokeStyle = '#7c9a4c'; c.lineWidth = 0.16; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -0.88); c.lineTo(0, -1.12); c.moveTo(-0.24, -1.12); c.lineTo(0.24, -1.12); c.stroke();
    } else if (t === 3) {
      ell(c, 0, 0, 0.95, 0.95); fill();
      c.fillStyle = '#4a3bbf'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 0.14 : 0.34; c.lineTo(Math.cos(a) * q, -0.45 + Math.sin(a) * q); } c.closePath(); c.fill();
    } else {
      ell(c, 0, 0, 1, 0.78); fill(); ell(c, -1, 0, 0.16, 0.2); c.fill(); ell(c, 1, 0, 0.16, 0.2); c.fill();
    }
    c.fillStyle = '#fffd'; ell(c,-.45,-.39,.105,.21,.7); c.fill();
    ell(c,-.19,-.56,.06,.06); c.fill();
    face(c,1,.1);
  }
  iceShell(s) {
    const c = this.c;
    rr(c, -s, -s, 2 * s, 2 * s, s * 0.36); c.fillStyle = 'rgba(106,198,255,.55)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.3; c.stroke();
    c.lineWidth = 1.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(-s * 0.66, -s * 0.18); c.lineTo(-s * 0.18, -s * 0.66); c.stroke();
  }

  drawPuzzle(g) {
    const c = this.c, L = g.L;
    rr(c, L.gx - 5, L.gy - 5, L.cell * g.cols + 10, L.cell * g.rows + 10, 12); c.fillStyle = '#fff7ea'; c.fill();
    const hint = g.hint && g.idleT >= g.hintDelay() && g.state === 'play' ? g.hint : null;
    const hs = new Set(hint ? hint.g.map(([a, b]) => a + ',' + b) : []);
    for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
      const p = g.grid[x][y]; if (!p) continue;
      const cx = L.gx + x * L.cell + L.cell / 2 + (p.shake > 0 ? Math.sin(this.t * 60) * 3 * p.shake : 0), cy = L.gy + y * L.cell + L.cell / 2 + p.off;
      const k = 1 + p.pop * 0.18;
      if (hs.has(x + ',' + y)) {
        const a = 0.55 + 0.35 * Math.sin(this.t * 6);
        rr(c, cx - L.cell / 2 + 2, cy - L.cell / 2 + 2, L.cell - 4, L.cell - 4, 9);
        c.strokeStyle = hint.frozen ? `rgba(160,220,255,${a})` : `rgba(255,207,63,${a})`; c.lineWidth = 2.5; c.stroke();
      }
      this.drawFruit(p.t, cx, cy, L.cell * 0.36 * k, 0);
      if (p.frozen) { c.save(); c.translate(cx, cy); this.iceShell(L.cell * 0.42); c.restore(); }
    }
    if (g.lock > 0) { c.fillStyle = `rgba(74,29,58,${Math.min(0.5, g.lock)})`; c.fillRect(0, 0, 360, L.pH); }
  }

  // タイル・ひさし・ミキサー台は固定。論理座標で一度だけ描く。
  interior(L) {
    if (this.wall) return this.wall;
    const tile = this.wall = document.createElement('canvas');
    tile.width=720; tile.height=1280;
    const c=tile.getContext('2d');
    c.scale(2,2);
    const box=(x,y,w,h,r,col)=>{
      rr(c,x,y,w,h,r); c.fillStyle=col; c.fill();
    };
    box(0,0,360,640,0,'#fff1dc');
    for(let i=0;i<16;i++) {
      box(i*24,200,1,240,0,'#f5dcc5');
      box(i*24,440,12,200,0,'#ff91ab55');
    }
    for(let i=0;i<10;i++){
      box(0,200+i*24,360,1,0,'#f5dcc5');
      box(0,440+i*24,360,12,0,'#ff91ab55');
    }
    box(0,0,360,201,16,'#dd738e');
    box(2,2,356,194,15,'#ffadbd');
    for(let i=0;i<15;i++){
      box(i*24,191,24,25,12,'#b14a6030');
      box(i*24,188,24,25,12,i%2?'#fff7ea':'#ff7395');
    }
    box(L.jarL,259,L.jarR-L.jarL,175,13,'#ffffff99');
    box(15,269,6,153,3,'white');
    box(4,440,352,112,10,'#c5798a');
    box(6,442,348,107,9,'#fff');
    box(9,445,342,101,7,'#ffede6');
    return tile;
  }

  drawFactory(g) {
    const c = this.c, L = g.L;
    c.fillStyle = 'rgba(140,205,225,.06)'; c.fillRect(L.jarL, L.beltAy + 9, L.jarR - L.jarL, L.bot - L.beltAy - 9);
    // 刃
    c.fillStyle = 'rgba(255,255,255,.045)'; ell(c, L.bx, L.by, L.bl, L.bl); c.fill();
    c.save(); if (g.bladeHit > 0) c.translate(Math.sin(this.t * 120) * 1.3, 0);
    c.lineCap = 'round';
    for (let k = 0; k < g.S.arms; k++) {
      const a = g.bladeAng + k * Math.PI / g.S.arms, dx = Math.cos(a) * L.bl, dy = Math.sin(a) * L.bl;
      c.strokeStyle = 'rgba(110,80,98,.8)'; c.lineWidth = 9; c.beginPath(); c.moveTo(L.bx - dx, L.by - dy); c.lineTo(L.bx + dx, L.by + dy); c.stroke();
      c.strokeStyle = '#e6eef2'; c.lineWidth = 4; c.beginPath(); c.moveTo(L.bx - dx, L.by - dy); c.lineTo(L.bx + dx, L.by + dy); c.stroke();
    }
    c.fillStyle = STEEL; ell(c, L.bx, L.by, 6, 6); c.fill(); c.restore();
    this.drawBelt(g, L.A0, L.A1, L.beltAy, 1); this.drawBelt(g, L.B0, L.B1, L.beltBy, -1);
    for (const b of g.bodies) this.drawBody(g, b);
    // 瓶のガラス（底は格子＝ゼリーだけが下へ抜ける）
    c.strokeStyle = 'rgba(98,168,180,.8)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(L.jarL, L.beltAy + 10); c.lineTo(L.jarL, L.bot); c.moveTo(L.jarR, L.bot); c.lineTo(L.jarR, L.beltBy + 10); c.stroke();
    c.setLineDash([5, 4]); c.beginPath(); c.moveTo(L.jarL, L.bot); c.lineTo(L.jarR, L.bot); c.stroke(); c.setLineDash([]);
    // カッター
    for (let i = 0; i < g.slots.length; i++) {
      const s = L.slots[i], n = g.slots[i], a = g.slotAnim[i] || 0;
      if (g.pending) { c.strokeStyle = `rgba(126,224,195,${0.5 + 0.4 * Math.sin(this.t * 8)})`; c.lineWidth = 2; rr(c, s.x - 16, s.y - 50, 32, 62, 8); c.stroke(); }
      if (!n) { c.fillStyle = 'rgba(159,180,192,.25)'; ell(c, s.x, s.y - 22, 4, 4); c.fill(); continue; }
      c.fillStyle = '#bd627a'; c.fillRect(s.x - 2, s.y - 44, 4, 18);
      c.save(); c.translate(s.x, s.y - 22 + a * 8);
      c.beginPath(); c.moveTo(-7, -6); c.lineTo(7, -6); c.lineTo(0, 12); c.closePath(); c.fillStyle = '#e6eef2'; c.fill();
      c.restore();
      c.fillStyle = INK; c.font = `900 9px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('×' + n, s.x, s.y - 26);
    }
    // 工場とお店の仕切り
    c.fillStyle = '#bd627a'; c.fillRect(0, L.fBot - 2, 360, 2);
  }
  drawBelt(g, x0, x1, y, dir) {
    const c = this.c;
    rr(c, x0 - 5, y - 1, x1 - x0 + 10, 11, 5.5); c.fillStyle = '#955066'; c.fill();
    c.save(); c.clip(); c.strokeStyle = 'rgba(255,222,169,.86)'; c.lineWidth = 2;
    const ph = (((g.beltPhase * dir) % 12) + 12) % 12;
    for (let x = x0 - 14 + ph; x < x1 + 14; x += 12) { c.beginPath(); c.moveTo(x, y + 1); c.lineTo(x + 4 * dir, y + 9); c.stroke(); }
    c.restore();
  }
  drawBody(g, b) {
    const c = this.c, f = FRUITS[b.t];
    let X = b.x, Y = b.y;
    if (b.hs > 0) { const k = clamp(b.hs / (b.hs0 || 0.07), 0, 1); X += Math.sin(this.t * 95 + b.r) * 3 * k; }
    const sc = Math.min(1, 0.4 + b.born * 5);
    if (b.ice) { c.save(); c.translate(X, Y); c.rotate(b.ang); c.fillStyle = rgb(f.jelly, 0.5); ell(c, 0, 0, b.r * 0.45, b.r * 0.45); c.fill(); this.iceShell(b.r * 0.95 * sc); c.restore(); return; }
    if (b.frac === 1) {
      const q = b.sq || 0; c.save(); c.translate(X, Y); c.scale(1 + q * 0.24, 1 - q * 0.2);
      this.drawFruit(b.t, 0, 0, b.r * sc, b.ang);
      if (b.frozen) { c.rotate(b.ang); this.iceShell(b.r * 1.06 * sc); }
      c.restore();
    } else {
      const R = g.L.R * sc, a = Math.PI * b.frac;
      c.save(); c.translate(X, Y); c.rotate(b.ang);
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, -a, a); c.closePath(); c.fillStyle = b.frozen ? '#dff3ff' : rgb(f.jelly, 0.95); c.fill();
      c.beginPath(); c.arc(0, 0, R - 1.3, -a, a); c.strokeStyle = f.color; c.lineWidth = 2.6; c.stroke();
      c.restore();
    }
    if (b.hp < b.mhp && b.frac === 1) {
      c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 2; c.beginPath(); c.arc(X, Y, b.r + 3, -1.57, -1.57 + 6.283 * Math.max(0, b.hp / b.mhp)); c.stroke();
    }
  }

  jellyBlob(x, y, r, col, ice, wob, stretch, ang) {
    const c = this.c;
    c.save(); c.translate(x, y);
    if (stretch) { c.rotate(ang); c.scale(1 + stretch, 1 / (1 + stretch * 0.6)); c.rotate(-ang); }
    const sq = clamp(wob, -0.35, 0.35);
    c.scale(1 + sq * 0.6, 1 - sq);
    c.beginPath(); c.moveTo(-r, r * 0.55);
    c.bezierCurveTo(-r * 1.05, -r * 0.45, -r * 0.55, -r * 1.02, 0, -r * 1.0);
    c.bezierCurveTo(r * 0.55, -r * 1.02, r * 1.05, -r * 0.45, r, r * 0.55);
    c.quadraticCurveTo(r * 0.9, r, 0, r); c.quadraticCurveTo(-r * 0.9, r, -r, r * 0.55);
    c.closePath();
    c.fillStyle = ice ? '#98dfff' : col; c.fill();
    const light = c.createLinearGradient(0,-r,0,r);
    light.addColorStop(0,'#fff9'); light.addColorStop(.43,'#fff0');
    light.addColorStop(.82,'#99105638'); light.addColorStop(1,'#fff9');
    c.fillStyle=light; c.fill();
    c.strokeStyle = ice ? 'rgba(255,255,255,.8)' : '#92235177'; c.lineWidth = 1.1; c.stroke();
    const shift = this.reduce ? 0 : .09*Math.sin(this.t*5+x*.1)+sq*.3;
    c.fillStyle = '#fffe'; ell(c,r*(-.44+shift),-.49*r,.22*r,.1*r,-.68); c.fill();
    ell(c,r*(-.12+shift),-.7*r,.06*r,.05*r); c.fill();
    c.strokeStyle='#fffa'; c.lineWidth=r*.045;
    c.beginPath(); c.moveTo(.84*r,.22*r); c.quadraticCurveTo(.95*r,.72*r,.42*r,.78*r); c.stroke();
    if (r>=7 && !ice) face(c,r,.12);
    c.restore();
  }

  // 仮: いい匂い。受け口から湯気の波が店の外（右上）へ流れ、♪とハートが立つ。強さは g.aroma（0〜1）。仕上げは Codex
  drawAroma(g) {
    const c = this.c, L = g.L, a = g.aroma, t = this.reduce ? 0 : this.t, B = CFG.tank.bowl.on ? bowl(g) : null;
    const wx = k => B ? B.x0r + 20 + k * (B.wr - 60) / 2 : L.tx0 + 30 + k * 50, wy = B ? B.yR - 6 : L.ty0 - 4;
    c.save(); c.globalAlpha = 0.25 + 0.55 * a; c.strokeStyle = '#ffb347'; c.lineWidth = 2.5; c.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const x0 = wx(k); c.beginPath();
      for (let i = 0; i <= 12; i++) { const u = i / 12, y = wy - u * 34 * a, x = x0 + u * 40 + Math.sin(u * 7 + t * 4 + k) * 5; i ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke();
    }
    c.globalAlpha = a; c.font = '900 12px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let k = 0; k < 2; k++) { const u = ((t * 0.5 + k * 0.5) % 1); c.fillStyle = k ? '#ff7fa0' : COIN; c.fillText(k ? '♥' : '♪', wx(k + 0.5) + u * 30, wy - 4 - u * 30); }
    rr(c, L.tx0 + 4, L.ty0 + 4, 112, 20, 10); c.fillStyle = 'rgba(255,196,60,.92)'; c.fill();
    c.fillStyle = '#6b3d00'; c.fillText('いい匂い 来客×' + (1 + a * CFG.aroma.boost).toFixed(1), L.tx0 + 60, L.ty0 + 14.5);
    c.restore();
  }

  // 仮: 器（ボウル）。2026-12-23 kawa のスケッチ。上のボウルにゼリーがたまり、ふち（受け口）を超えると外へこぼれる。
  // ボウルの底は横長の管につながり、客はそこからストローで吸う。黄色の帯＝いい匂いの帯（ふちのすぐ下）。仕上げは Codex
  drawBowl(g) {
    const c = this.c, L = g.L, b = bowl(g), fill = tankFlavorVol(g) / g.S.cap, AR = CFG.aroma, t = this.reduce ? 0 : this.t;
    const xs = g.cust.map((_, i) => L.seatX(i)), mx0 = Math.min(b.x0b, ...xs) - 14, mx1 = Math.max(b.x1b, ...xs) + 14;
    rr(c, mx0, b.yB - 1, mx1 - mx0, 10, 5); c.fillStyle = '#f7c6d4'; c.fill(); c.strokeStyle = 'rgba(189,98,122,.8)'; c.lineWidth = 2; c.stroke();
    const path = () => { c.beginPath(); c.moveTo(b.x0r, b.yR); c.lineTo(b.x0b, b.yB); c.lineTo(b.x1b, b.yB); c.lineTo(b.x1r, b.yR); };
    path(); c.closePath(); c.fillStyle = '#fff5ed'; c.fill();
    if (AR.on) {
      const yz = levelY(g, aromaFrom(g));
      c.save(); path(); c.closePath(); c.clip(); c.fillStyle = g.aromaOn ? 'rgba(255,196,60,.36)' : 'rgba(255,196,60,.16)'; c.fillRect(b.x0r, b.yR, b.wr, yz - b.yR); c.restore();
    }
    for (const j of g.jelly) this.jellyBlob(j.x, j.y, j.r, rgb(FRUITS[j.t].jelly, 0.92), j.ice, j.wob, this.reduce ? 0 : clamp(j.vy/1400,0,.24), Math.PI/2);
    const near = fill >= 0.95, pul = near && !this.reduce ? 0.5 + 0.5 * Math.sin(t * 14) : 1;
    path(); c.lineJoin = 'round'; c.strokeStyle = near ? BERRY : '#e78aa3'; c.lineWidth = 3.5; c.stroke();
    // ふち（受け口）: 外へ反った太いリップと、口をわたる点線。ここを超えるとあふれる
    c.lineCap = 'round'; c.lineWidth = 6; c.strokeStyle = near ? `rgba(223,22,59,${0.55 + 0.45 * pul})` : '#d9963a';
    for (const [x, sd] of [[b.x0r, -1], [b.x1r, 1]]) { c.beginPath(); c.moveTo(x, b.yR + 2); c.quadraticCurveTo(x + sd * 5, b.yR - 4, x + sd * 13, b.yR - 3); c.stroke(); }
    c.save(); c.setLineDash([5, 5]); c.lineWidth = 1.5; c.strokeStyle = near ? BERRY : 'rgba(201,138,43,.7)'; c.beginPath(); c.moveTo(b.x0r + 4, b.yR); c.lineTo(b.x1r - 4, b.yR); c.stroke(); c.restore();
    // 今の面の高さ（右の壁の外の▶）と、ふちの文字
    const yl = levelY(g, Math.min(1.05, fill)), wl = (b.wb + (b.wr - b.wb) * clamp((b.yB - yl) / b.h, 0, 1)) / 2;
    c.fillStyle = g.aromaOn ? COIN : near ? BERRY : '#bd627a'; c.beginPath(); c.moveTo(b.cx + wl + 4, yl); c.lineTo(b.cx + wl + 12, yl - 5); c.lineTo(b.cx + wl + 12, yl + 5); c.fill();
    c.font = '900 10px ' + FONT; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = near ? BERRY : '#a0661a';
    const lx = Math.min(L.W - 40, b.x1r + 16); c.fillText(fill >= 1 ? 'あふれる！' : 'ふち', lx, b.yR - 4);
    if (AR.on && b.x1r + 16 < L.W - 40) { c.fillStyle = '#a06a00'; c.fillText('いい匂い', lx, (b.yR + levelY(g, aromaFrom(g))) / 2 + 3); }
    // あふれたゼリー（ふちから外へこぼれて落ちる）
    for (const p of g.spillFx || []) { const a = clamp(1 - p.life / 1.1, 0, 1); this.jellyBlob(p.x, p.y, Math.max(3, p.r * (0.6 + 0.4 * a)), rgb(FRUITS[p.t].jelly, 0.9 * a), p.ice, 0, 0.25, Math.atan2(p.vy, p.vx)); }
  }

  drawShop(g) {
    const c = this.c, L = g.L;
    if (CFG.tank.bowl.on) this.drawBowl(g); else this.drawBox(g);
    if (CFG.tank.spill.on && g.state === 'play' && g.aroma > 0.02) this.drawAroma(g);
    // 席・吸い込み口・客
    for (let i = 0; i < g.cust.length; i++) {
      const x = L.seatX(i), cu = g.cust[i], n = L.nozzle(i);
      c.fillStyle = '#bd627a'; rr(c, n.x - 6, n.y - 3, 12, 7, 3); c.fill();
      if (cu) this.drawCust(g, cu, i, x);
    }
    this.drawQueue(g);
    this.drawNeko(g);
  }
  // 前の箱（CFG.tank.bowl.on=false）
  drawBox(g) {
    const c = this.c, L = g.L;
    // ゼリー受け
    rr(c, L.tx0, L.ty0, L.tx1 - L.tx0, L.ty1 - L.ty0, 6); c.fillStyle = "#fff5ed"; c.fill();
    const fill = tankFlavorVol(g) / g.S.cap, spill = CFG.tank.spill.on, AR = CFG.aroma, H = L.ty1 - L.ty0;
    if (spill) {
      // 仮: 量のめもり（右はし）。上の線＝受け口（ここを超えるとあふれて時間がへる）、黄色の帯＝いい匂いの帯（ギリギリ）
      const gx = L.tx1 - 6;
      c.fillStyle = 'rgba(159,180,192,.25)'; c.fillRect(gx, L.ty0, 5, H);
      if (AR.on) { c.fillStyle = 'rgba(255,196,60,.35)'; c.fillRect(gx - 1, L.ty0, 7, H * (1 - aromaFrom(g))); }
      c.fillStyle = g.aromaOn ? COIN : fill > 0.6 ? '#f2a6b8' : 'rgba(159,180,192,.8)'; c.fillRect(gx, L.ty1 - H * Math.min(1, fill), 5, H * Math.min(1, fill));
      c.fillStyle = '#8a5a00'; c.fillRect(gx - 3, L.ty0, 11, 2);
      // 仮: ゼリー受けの中の「受け口」の線（ここまでゼリーの山が来たらあふれはじめる）と、その下のいい匂いの帯
      const by = brimY(g), bz = L.ty1 - (L.ty1 - by) * (AR.on ? aromaFrom(g) : 1);
      if (AR.on) { c.fillStyle = g.aromaOn ? 'rgba(255,196,60,.28)' : 'rgba(255,196,60,.12)'; c.fillRect(L.tx0 + 2, by, L.tx1 - L.tx0 - 12, bz - by); }
      c.save(); c.setLineDash([6, 5]); c.strokeStyle = fill >= 1 ? BERRY : '#c98a2b'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(L.tx0 + 2, by); c.lineTo(L.tx1 - 10, by); c.stroke(); c.restore();
      c.font = '800 10px ' + FONT; c.textAlign = 'right'; c.textBaseline = 'bottom'; c.fillStyle = fill >= 1 ? BERRY : '#a0661a';
      c.fillText(fill >= 1 ? '受け口 あふれる！' : '受け口', L.tx1 - 12, by - 1);
    } else {
      c.fillStyle = fill > 0.9 ? BERRY : fill > 0.7 ? COIN : 'rgba(159,180,192,.6)'; c.fillRect(L.tx1 - 4, L.ty1 - H * Math.min(1, fill), 3, H * Math.min(1, fill));
    }
    for (const j of g.jelly) this.jellyBlob(j.x, j.y, j.r, rgb(FRUITS[j.t].jelly, 0.92), j.ice, j.wob, this.reduce ? 0 : clamp(j.vy/1400,0,.24), Math.PI/2);
    c.strokeStyle = 'rgba(240,164,153,.75)'; c.lineWidth = 2; rr(c, L.tx0, L.ty0, L.tx1 - L.tx0, L.ty1 - L.ty0, 6); c.stroke();
    if (!spill && g.state === 'play' && fill > .9) {
      c.save();
      c.strokeStyle='#df163b'; c.lineWidth=this.reduce ? 3 : 3+Math.cos(this.t*Math.PI*2.5);
      rr(c,L.tx0,L.ty0,L.tx1-L.tx0,L.ty1-L.ty0,8); c.stroke();
      rr(c,218,L.ty0+4,128,26,13); c.fillStyle='#cb1239'; c.fill();
      c.font='900 13px '+FONT; c.textBaseline='middle'; c.textAlign='center';
      c.fillStyle='#fff'; c.fillText(fill>=1?'受け皿がいっぱい！':'もうすぐいっぱい！',282,L.ty0+17);
      c.restore();
    }
  }
  // 行列の受け皿（仮）。工場の右下に、マスつきの折り返しレーン（g.L.tray / g.L.qSlot）。
  // 空きマスも全部見せる。客は欲しい味のTシャツ色の丸＋フルーツの絵（色だけに頼らない）。行列が進むと前のマスへすべる
  drawQueue(g) {
    const c = this.c, L = g.L, T = L.tray, cap = g.queueCap(), n = g.queue.length, lv = g.queueLevel();
    const pul = this.reduce ? 1 : 0.5 + 0.5 * Math.sin(this.t * (lv >= 3 ? 16 : 9));
    const edge = lv >= 2 ? `rgba(255,92,122,${0.55 + 0.45 * pul})` : lv === 1 ? 'rgba(255,207,63,.85)' : 'rgba(200,235,245,.35)';
    rr(c, T.x0 - 3, T.y0 - 3, T.x1 - T.x0 + 6, T.y1 - T.y0 + 6, 8); c.fillStyle = lv >= 2 ? '#52172c' : '#582d49'; c.fill();
    c.strokeStyle = edge; c.lineWidth = lv >= 2 ? 2.5 : 1.5; c.stroke();
    // 見出し: 「行列 n/cap」と、段階に合わせた記号（!／⚠）と残りの人数
    c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = `700 10px ${FONT}`;
    const hy = T.y0 + T.head / 2 - 1;
    if (lv >= 1) this.warnIcon(T.x0 + 6, hy, lv >= 2 ? BERRY : COIN, 6);
    c.textAlign = 'left'; c.font = `700 10px ${FONT}`; c.fillStyle = lv >= 2 ? '#ffafc2' : lv === 1 ? COIN : CREAM;
    c.fillText(`行列 ${n}/${cap}`, T.x0 + (lv >= 1 ? 15 : 2), hy);
    c.textAlign = 'right'; c.font = `700 9px ${FONT}`;
    const rush = rushMul(g); // 仮（Opus）: ベルの行列ボーナス中は、注意の段階の見出しに倍率を出す
    c.fillText(lv >= 2 ? `あと${cap - n}人` : rush > 1 ? `ボーナス×${rush.toFixed(1)}` : '↓先頭', T.x1 - 1, hy);
    // レーン（へび型の溝）
    const s0 = L.qSlot(0, cap), rows = s0.rows, per = CFG.queue.perRow;
    c.strokeStyle = 'rgba(200,235,245,.10)'; c.lineWidth = s0.s * 0.78; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
    for (let k = 0; k < rows * per; k++) { const p = L.qSlot(k, cap); k ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); }
    c.stroke(); c.lineCap = 'butt';
    // マス
    const rad = Math.min(8, s0.s * 0.36);
    for (let k = 0; k < cap; k++) { const p = L.qSlot(k, cap); c.strokeStyle = k >= cap - 2 ? 'rgba(255,92,122,.35)' : 'rgba(200,235,245,.25)'; c.lineWidth = 1; ell(c, p.x, p.y, rad, rad); c.stroke(); }
    // 客（すべって前へ）
    this.qpos ||= new WeakMap();
    for (let k = 0; k < n; k++) {
      const cu = g.queue[k], p = L.qSlot(k, cap);
      let q = this.qpos.get(cu); if (!q) { q = { x: p.x, y: p.y - 6, a: 0 }; this.qpos.set(cu, q); }
      const kk = this.reduce ? 1 : 0.25; q.x += (p.x - q.x) * kk; q.y += (p.y - q.y) * kk; q.a = Math.min(1, q.a + 0.15);
      c.globalAlpha = q.a;
      c.fillStyle = FRUITS[cu.want[0]].color; ell(c, q.x, q.y, rad, rad); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1; c.stroke();
      this.drawFruit(cu.want[0], q.x - (cu.want.length > 1 ? rad * 0.3 : 0), q.y, rad * 0.55, 0);
      if (cu.want.length > 1) this.drawFruit(cu.want[1], q.x + rad * 0.45, q.y - rad * 0.35, rad * 0.38, 0);
      c.globalAlpha = 1;
    }
    // 仮: カップを取りに来ているお客さん（CFG.stock.auto、要判断29）。手を上げる代わりに、黄色の輪が持っていくまでの時間で一周し、上に「カップ」の札（仕上げは Codex）
    const R = g.stockReach || [], D = CFG.stock.auto ? CFG.stock.auto.delay : 1;
    for (const r of R) {
      if (!r) continue; const k = g.queue.indexOf(r.cu); if (k < 0) continue;
      const q = this.qpos.get(r.cu) || L.qSlot(k, cap), f = Math.min(1, r.t / D);
      c.strokeStyle = COIN; c.lineWidth = 2.5; c.beginPath(); c.arc(q.x, q.y, rad + 3, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); c.stroke();
      rr(c, q.x - 13, q.y - rad - 15, 26, 11, 5); c.fillStyle = COIN; c.fill();
      c.fillStyle = INK; c.font = `800 8px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('カップ', q.x, q.y - rad - 9.5);
    }
  }
  // 三角に「!」の警告記号
  warnIcon(x, y, col, r) {
    const c = this.c; c.fillStyle = col; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * 1.05, y + r * 0.8); c.lineTo(x - r * 1.05, y + r * 0.8); c.closePath(); c.fill();
    c.fillStyle = INK; c.font = `900 ${Math.round(r * 1.3)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', x, y + r * 0.15);
  }
  // 行列の警告（画面全体）: 段階2で画面のふちが赤く脈打つ、段階3で強く・速く、全体にも赤み。帯に記号と文言（色だけに頼らない）
  drawQueueAlarm(g) {
    const lv = g.state === 'play' ? g.queueLevel() : 0; if (lv < 2) return;
    const c = this.c, pul = this.reduce ? 0.7 : 0.5 + 0.5 * Math.sin(this.t * (lv >= 3 ? 14 : 7));
    // 段階が上がった直後（g.queueLvT 秒）は強く、そのあとは落ち着かせる（慣れて効かなくならないように。仮。仕上げは Codex）
    const fresh = Math.max(0, 1 - g.queueLvT / 2.5), calm = 0.6 + 0.4 * fresh;
    const w = (lv >= 3 ? 36 : 20) * (0.8 + 0.4 * fresh), a = (lv >= 3 ? 0.8 : 0.5) * (0.5 + 0.5 * pul) * calm;
    for (const [x0, y0, x1, y1, X, Y, ww, hh] of [[0, 0, 0, w, 0, 0, 360, w], [0, 640, 0, 640 - w, 0, 640 - w, 360, w], [0, 0, w, 0, 0, 0, w, 640], [360, 0, 360 - w, 0, 360 - w, 0, w, 640]]) {
      const gr = c.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, `rgba(255,40,70,${a})`); gr.addColorStop(1, 'rgba(255,40,70,0)');
      c.fillStyle = gr; c.fillRect(X, Y, ww, hh);
    }
    if (lv >= 3) { c.fillStyle = `rgba(255,40,70,${(0.04 + 0.12 * fresh) * (0.5 + 0.5 * pul)})`; c.fillRect(0, 0, 360, 640); } // 画面全体の赤みは上がった直後だけ強く（盤面を見えにくくしない）
    // 帯（工場の上のはし）
    const T = g.L.tray, by = g.L.fy + 6, txt = lv >= 3 ? `あふれる！ あと${g.queueCap() - g.queue.length}人` : '行列があふれそう！';
    c.font = `700 12px ${FONT}`; const tw = c.measureText(txt).width + 30;
    rr(c, 180 - tw / 2, by, tw, 20, 10); c.fillStyle = `rgba(120,10,30,${0.75 + 0.2 * pul})`; c.fill();
    this.warnIcon(180 - tw / 2 + 13, by + 10, CREAM, 6);
    c.fillStyle = CREAM; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(txt, 180 - tw / 2 + 23, by + 10.5);
  }
  // まねきねこ（仮）。タップで手をふる。来客ブースト中は小さなゲージ
  drawNeko(g) {
    const c = this.c, n = g.L.neko, nk = g.neko, x = n.x, y = n.y;
    c.fillStyle='#cc727c'; ell(c,x,y,15,21); c.fill();
    c.fillStyle = '#fff3d9'; ell(c, x, y + 6, 11, 10); c.fill(); ell(c, x, y - 7, 10, 9); c.fill();
    c.beginPath(); c.moveTo(x - 9, y - 11); c.lineTo(x - 6, y - 19); c.lineTo(x - 2, y - 14); c.moveTo(x + 9, y - 11); c.lineTo(x + 6, y - 19); c.lineTo(x + 2, y - 14); c.fill();
    c.fillStyle = INK; ell(c, x - 4, y - 7, 1.4, 1.4); c.fill(); ell(c, x + 4, y - 7, 1.4, 1.4); c.fill();
    c.fillStyle = BERRY; ell(c, x, y + 3, 3, 3); c.fill();
    const a = -0.4 - Math.sin(nk.wave * Math.PI) * 0.9; // 上げた手
    c.save(); c.translate(x - 9, y - 1); c.rotate(a); c.fillStyle = '#fff3d9'; rr(c, -3, -11, 6, 12, 3); c.fill(); c.restore();
    if (nk.boost > 0.005) { c.fillStyle = 'rgba(74,29,58,.7)'; rr(c, x - 12, y + 17, 24, 3, 1.5); c.fill(); c.fillStyle = COIN; rr(c, x - 12, y + 17, 24 * Math.min(1, nk.boost / (CFG.neko.fullOn ? CFG.neko.fullMax : CFG.neko.max)), 3, 1.5); c.fill(); } // 仮: 満杯中の上限（案イ）までを1本で
  }
  drawCust(g, cu, i, x) {
    const c = this.c, L = g.L, P = CFG.cup;
    let dy = 0, al = 1;
    const C = CFG.cust;
    if (cu.st === 'in') { dy = (1 - cu.t / C.inT) * 30; al = cu.t / C.inT; }
    else if (cu.st === 'leave') { dy = cu.t / C.leaveT * 30; al = 1 - cu.t / C.leaveT; }
    c.save(); c.globalAlpha = clamp(al, 0, 1);
    const nozzleX = L.nozzle(i).x, pipeY = CFG.tank.bowl.on ? L.ty1 + 4 : L.ty1 + 2;
    if (g.seats === 5) x -= i === 4 ? 6 : i*3;
    const by = L.cy + 18 + dy;
    // ゼリーカップを選んでいるとき、渡せる客を光らせる
    if (g.stockSel >= 0 && g.stocks[g.stockSel] && cu.st === 'wait' && cu.want.includes(g.stocks[g.stockSel].t)) {
      c.strokeStyle = `rgba(126,224,195,${0.5 + 0.4 * Math.sin(this.t * 8)})`; c.lineWidth = 2.5; rr(c, x - 24, by - 12, 58, 78, 12); c.stroke();
    }
    // 5席時は右端のカップを左に置き、猫のタップ範囲を空ける。
    const side = x+32 > L.neko.hit.x0 ? -1 : 1;
    // ストロー
    const sucking = cu.st === 'wait' && cu.cup.cur;
    c.strokeStyle = cu.boost > 0 ? MINT : 'rgba(186,89,121,.8)'; c.lineWidth = cu.boost > 0 ? 4 : 3;
    c.beginPath(); c.moveTo(x + 26*side, by + 22); c.lineTo(x + 26*side, pipeY); c.lineTo(CFG.tank.bowl.on ? x + 26*side : nozzleX, pipeY); c.stroke();
    // 吸われているゼリー
    if (sucking) {
      const j = cu.cup.cur, n = L.nozzle(i), k = clamp(1 - j.vol / Math.max(0.01, j.vol + 0.2), 0, 1);
      const jx = j.x + (n.x - j.x) * 0.6, jy = j.y + (n.y - j.y) * 0.6, ang = Math.atan2(n.y - jy, n.x - jx);
      this.jellyBlob(jx, jy, Math.max(3, j.r), rgb(FRUITS[j.t].jelly, 0.95), j.ice, Math.sin(this.t * 30) * 0.12, 0.35 + k * 0.3, ang);
    }
    // 体
    const look = cu.look, skin = SKIN[look % 4], hair = HAIR[(look >> 3) % 5];
    const wf = FRUITS[cu.want[0]];
    c.fillStyle = cu.sad ? '#6d7f8a' : wf.color; rr(c, x - 17, by + 18, 34, 36, 10); c.fill();
    c.fillStyle = CREAM; rr(c,x-16,by+23,32,20,9); c.fill();
    // Tシャツの柄（欲しい味）
    this.drawFruit(cu.want[0], x - (cu.want.length > 1 ? 7 : 0), by + 33, 7, 0);
    if (cu.want.length > 1) this.drawFruit(cu.want[1], x + 8, by + 33, 7, 0);
    c.fillStyle = skin; ell(c, x, by + 6, 13, 13); c.fill();
    c.fillStyle = hair; c.beginPath(); c.arc(x, by + 2, 13, Math.PI * 1.05, Math.PI * 1.95); c.fill();
    c.fillStyle = INK; const happy = cu.st === 'serve';
    if (happy) { c.strokeStyle = INK; c.lineWidth = 1.5; c.beginPath(); c.arc(x - 5, by + 7, 2, Math.PI, 0); c.moveTo(x+3,by+7); c.arc(x + 5, by + 7, 2, Math.PI, 0); c.stroke(); }
    else { ell(c, x - 5, by + 7, 1.6, 1.6); c.fill(); ell(c, x + 5, by + 7, 1.6, 1.6); c.fill(); }
    c.fillStyle='#f18887';
    for (const dx of [-8,8]) { ell(c,x+dx,by+10,2.4,1.4); c.fill(); }
    c.strokeStyle=INK; c.lineWidth=1.4; c.beginPath();
    c.arc(x,by+9,2.4,.2,2.94); c.stroke();
    // コップ（欲しい味の色で満ちていく。氷は上に白っぽく）
    const cw = 16, ch = 22, cx = x + 24*side, cy = by + 44;
    c.fillStyle = 'rgba(255,255,255,.85)'; rr(c, cx - cw / 2, cy - ch, cw, ch, 3); c.fill();
    let acc = 0;
    for (let t = 0; t < 5; t++) { const v = cu.cup.mix[t]; if (v <= 0) continue; const h = v / P.size * ch; c.fillStyle = rgb(FRUITS[t].jelly); c.fillRect(cx - cw / 2 + 1, cy - acc - h, cw - 2, h); acc += h; }
    if (cu.cup.ice > 0) { const h = cu.cup.ice / P.size * ch; c.fillStyle = 'rgba(220,244,255,.85)'; c.fillRect(cx - cw / 2 + 1, cy - acc - h, cw - 2, h); acc += h; }
    c.strokeStyle = 'rgba(161,73,110,.9)'; c.lineWidth = 1.2; rr(c, cx - cw / 2, cy - ch, cw, ch, 3); c.stroke();
    // 待ち時間
    if (cu.st === 'wait') {
      const k = clamp(cu.p / cu.mp, 0, 1);
      c.fillStyle = 'rgba(74,29,58,.7)'; rr(c, x - 18, by + 57, 36, 5, 2.5); c.fill();
      c.fillStyle = k > 0.5 ? MINT : k > 0.25 ? COIN : BERRY; rr(c, x - 18, by + 57, 36 * k, 5, 2.5); c.fill();
    }
    c.restore();
  }

  drawLast10(g) {
    if (g.state !== 'play' || g.time > 10 || g.time <= 0) return;
    const c = this.c, met = g.earned >= g.quota, a = this.reduce ? 0.6 : 0.5 + 0.5 * Math.sin(this.t * Math.PI * (met ? 1 : 2.4));
    c.globalAlpha = met ? 0.08 + 0.04 * a : 0.16 + 0.1 * a; c.fillStyle = met ? COIN : BERRY;
    c.font = `400 ${Math.round(g.L.fH * 0.5)}px ${DFONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(Math.ceil(g.time)), 360 * 0.3, g.L.fy + g.L.fH * 0.62); c.globalAlpha = 1;
  }

  drawFx(g) {
    const c = this.c;
    for (const p of this.fx) {
      const a = clamp(p.life / p.max, 0, 1);
      c.globalAlpha = a;
      if (p.type === 'coin') {
        c.save(); c.translate(p.x+p.dx*(1-a),p.y-p.height*4*a*(1-a));
        c.scale(.32+.68*Math.abs(Math.cos(a*9)),1);
        ell(c,0,0,6,7); c.fillStyle=COIN; c.fill();
        c.strokeStyle='#b46317'; c.lineWidth=1.4; c.stroke();
        c.fillStyle=CREAM; c.fillRect(-1,-4,2,7); c.restore();
      }
      else if (p.type === 'drop') { c.fillStyle = p.col; ell(c, p.x, p.y, p.s, p.s); c.fill(); }
      else if (p.type === 'shard') { c.fillStyle = p.col; c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.beginPath(); c.moveTo(0, -p.s * 1.6); c.lineTo(p.s, 0); c.lineTo(0, p.s * 1.6); c.lineTo(-p.s, 0); c.closePath(); c.fill(); c.restore(); }
      else if (p.type === 'spark') { c.strokeStyle = p.col; c.lineWidth = 1.2; const s = p.s * 1.8 * a; c.beginPath(); c.moveTo(p.x - s, p.y); c.lineTo(p.x + s, p.y); c.moveTo(p.x, p.y - s); c.lineTo(p.x, p.y + s); c.stroke(); }
      else if (p.type === 'ring') { c.globalAlpha = a * 0.8; c.strokeStyle = p.col; c.lineWidth = 2.5; c.beginPath(); c.arc(p.x, p.y, p.s * (1 - a) + 4, 0, 6.283); c.stroke(); }
      else if (p.type === 'hit') {
        const R = p.s * (0.75 + 0.55 * (1 - a)); c.globalAlpha = Math.min(1, a * 1.7); c.save(); c.translate(p.x, p.y); c.rotate(p.a || 0);
        c.beginPath(); for (let i = 0; i < 8; i++) { const q = i % 2 ? R * 0.42 : R, an = i * Math.PI / 4; c.lineTo(Math.cos(an) * q, Math.sin(an) * q); } c.closePath();
        c.strokeStyle = 'rgba(74,29,58,.85)'; c.lineWidth = 2.4; c.stroke(); c.fillStyle = '#fff'; c.fill(); c.fillStyle = p.col; ell(c, 0, 0, R * 0.3, R * 0.3); c.fill(); c.restore();
      } else if (p.type === 'trail') { c.globalAlpha = a * 0.7; c.strokeStyle = '#dff3ff'; c.lineWidth = 4 * a + 0.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x2, p.y2); c.stroke(); }
    }
    c.globalAlpha = 1; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (const t of this.texts) {
      c.globalAlpha = clamp(t.life * 2, 0, 1); c.font = `900 ${t.size}px ${FONT}`; c.lineWidth = 4; c.strokeStyle = 'rgba(74,29,58,.9)';
      const w = Math.min(344,c.measureText(t.s).width);
      const x = clamp(t.x,6+w/2,354-w/2);
      const hop = this.reduce ? 0 : 10*Math.sin(Math.PI*clamp((1.1-t.life)*3,0,1));
      const y = Math.max(t.size,t.y-hop);
      c.strokeText(t.s,x,y,344); c.fillStyle=t.col; c.fillText(t.s,x,y,344);
    }
    if (g.tip) { // チュートリアルの吹き出し（仮）
      const tp = g.tip, ls = tp.s.split('\n'); c.font = `900 13px ${FONT}`;
      let w = 0; for (const l of ls) w = Math.max(w, c.measureText(l).width); w += 26;
      const h = ls.length * 18 + 10, x = clamp(180 - w / 2, 4, 356 - w), y = tp.y - h / 2 + (this.reduce ? 0 : Math.sin(this.t * 4) * 2);
      c.globalAlpha = clamp(tp.t * 5, 0, 1); rr(c, x, y, w, h, 14); c.fillStyle = CREAM; c.fill(); c.strokeStyle = 'rgba(74,29,58,.9)'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#23323b'; c.textAlign = 'center'; c.textBaseline = 'middle'; ls.forEach((l, i) => c.fillText(l, x + w / 2, y + 14 + i * 18));
      c.globalAlpha = 1;
    }
    if (this.banner) {
      const b = this.banner; c.globalAlpha = clamp(b.t, 0, 1); c.font = `400 26px ${DFONT}`; c.lineWidth = 7; c.strokeStyle = 'rgba(74,29,58,.92)';
      c.strokeText(b.s, 180, g.L.fy + g.L.fH * 0.34); c.fillStyle = b.col || CREAM; c.fillText(b.s, 180, g.L.fy + g.L.fH * 0.34);
    }
    c.globalAlpha = 1;
  }
  trail(x, y, x2, y2) { this.fx.push({ type: 'trail', x, y, x2, y2, life: 0.2, max: 0.2 }); }
}

function ell(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, 6.2832); }
function rr(c, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

function face(c,r,y) {
  c.save(); c.scale(r,r); c.translate(0,y);
  for(const side of [-1,1]) {
    c.fillStyle='#ff88a8'; ell(c,side*.5,.14,.13,.074); c.fill();
    c.fillStyle='#341631'; ell(c,side*.34,0,.105,.139); c.fill();
    c.fillStyle='white'; ell(c,side*.34-.025,-.052,.034,.036); c.fill();
  }
  c.lineCap='round'; c.lineWidth=.061; c.strokeStyle='#341631';
  c.beginPath(); c.arc(0,.045,.134,.34,2.8); c.stroke(); c.restore();
}

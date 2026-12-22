// ASMR 合成音（初版・Opus作の仮実装。Codex に引き継ぎ予定 → docs/HANDOFF.md）
// 元ゲーム「改」の合成音を移植し、ゼリー用（着地ぷるん・吸い込みちゅるっ）を足した。
// フルーツごとのペンタトニック: いちご=ド オレンジ=レ メロン=ミ ブルーベリー=ソ レモン=ラ
const PM = [1, 1.1225, 1.2599, 1.4983, 1.6818], HARM = [1, 1.5, 2, 2.5, 3, 4];
const pm = t => PM[t] || 1;
const rnd = (a, b) => a + Math.random() * (b - a);

export class Audio {
  constructor() { this.AC = null; this.muted = false; this.duckT = 0; this.last = {}; }
  init() {
    if (this.AC) { if (this.AC.state === 'suspended') this.AC.resume(); return; }
    try {
      const AC = this.AC = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
      this.master = AC.createGain(); this.master.gain.value = 0.9;
      const cp = AC.createDynamicsCompressor(); this.master.connect(cp); cp.connect(AC.destination);
      this.noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { this.AC = null; }
  }
  out(x) {
    if (x === undefined || !this.AC.createStereoPanner) return this.master;
    const p = this.AC.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, (x / 360) * 2 - 1)) * 0.75; p.connect(this.master); return p;
  }
  tone(f0, f1, dur, vol, type, x, delay) {
    if (!this.AC || this.muted) return; const AC = this.AC, t = AC.currentTime + (delay || 0);
    const o = AC.createOscillator(), g = AC.createGain(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out(x)); o.start(t); o.stop(t + dur + 0.03);
  }
  noise(dur, vol, ft, f0, q, x, delay, f1) {
    if (!this.AC || this.muted) return; const AC = this.AC, t = AC.currentTime + (delay || 0);
    const s = AC.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const fl = AC.createBiquadFilter(); fl.type = ft; fl.frequency.setValueAtTime(f0, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); fl.Q.value = q || 1;
    const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.out(x)); s.start(t, Math.random() * 0.9); s.stop(t + dur + 0.03);
  }
  // 同じ音が鳴りすぎないように間引く
  gate(k, ms) { const n = performance.now(); if (n - (this.last[k] || 0) < ms) return false; this.last[k] = n; return true; }
  duck() { return performance.now() < this.duckT ? 0.45 : 1; }

  onEvents(evs) {
    if (!this.AC || this.muted) return;
    for (const e of evs) {
      const m = pm(e.t), x = e.x;
      switch (e.type) {
        case 'match': { const s = [1, 1.1225, 1.2599, 1.4983, 1.6818, 2, 2.245]; for (let i = 0; i < Math.min(e.n, 7); i++) { const f = 523.25 * m * s[i]; this.tone(f, f, 0.2, 0.1, 'triangle', undefined, i * 0.055); } this.noise(0.1, 0.08, 'bandpass', 1800 * m, 2); break; }
        case 'thaw': case 'frozenDrop': this.noise(0.04, 0.25, 'highpass', 4500, 1, x); for (let i = 0; i < 4; i++) { const f = 1046.5 * m * HARM[i + 1]; this.tone(f, f * 0.99, rnd(0.1, 0.24), 0.04, 'sine', x, i * 0.05); } break;
        case 'frost': this.noise(0.09, 0.05, 'highpass', 5200, 1, x); this.tone(2600, 3100, 0.12, 0.018, 'sine', x, 0.02); break;
        case 'slice': {
          const root = 523.25 * m; this.duckT = performance.now() + 180;
          if (e.frozen) { this.noise(0.05, 0.5, 'highpass', 4200 * m, 1, x); this.noise(0.14, 0.28, 'bandpass', 2800 * m, 3, x, 0.01); this.tone(190 * m, 90 * m, 0.07, 0.3, 'sine', x, 0.005); for (let i = 0; i < 6; i++) { const f = root * 2 * HARM[i]; this.tone(f, f * 0.995, rnd(0.12, 0.34), 0.04, 'sine', x, 0.02 + i * 0.045); } }
          else { this.noise(0.08, 0.3, 'highpass', 2600 * m, 1, x); this.noise(0.18, 0.42, 'bandpass', 760 * m, 1.3, x, 0.02, 280 * m); this.tone(150 * m, 68 * m, 0.1, 0.34, 'sine', x, 0.035); this.tone(root, root, 0.22, 0.09, 'triangle', x, 0.03); }
          break;
        }
        case 'thump': if (this.gate('thump', 45)) { const k = this.duck(); this.tone(130.8 * m, 65 * m, 0.08, 0.2 * k, 'sine', x); this.noise(0.05, 0.1 * k, 'lowpass', 520 * m, 1, x); } break;
        case 'clink': if (this.gate('clink', 90)) { const f = 2093 * m; this.tone(f, f * 0.995, 0.24, 0.06, 'sine', x); this.tone(f * 1.5, f * 1.49, 0.14, 0.025, 'sine', x); } break;
        case 'jelly': this.tone(261.6 * m, 392 * m, 0.1, 0.13, 'sine', x); this.noise(0.12, 0.08, 'lowpass', 700 * m, 2, x); break;
        case 'iceJelly': this.tone(1568 * m, 1568 * m, 0.2, 0.05, 'sine', x); break;
        case 'jellyLand': if (this.gate('land', 70)) { const k = this.duck() * Math.min(1, 0.4 + (e.vol || 0.5)); this.tone(196 * m, 150 * m, 0.14, 0.09 * k, 'sine', x); this.tone(392 * m, 330 * m, 0.09, 0.03 * k, 'sine', x, 0.02); } break;
        case 'suckStart': if (this.gate('suck', 60)) { this.tone(330 * m, 880 * m, 0.16, 0.06, 'sine', x); this.noise(0.14, 0.05, 'bandpass', 1400 * m, 3, x, 0, 2600 * m); } break;
        case 'suckEnd': if (this.gate('suckE', 60)) this.tone(1046 * m, 1046 * m, 0.08, 0.04, 'triangle', x); break;
        case 'sale': {
          this.duckT = performance.now() + 200;
          for (let i = 0; i < 5; i++) this.tone(rnd(240, 330) + i * 30, rnd(560, 760) + i * 30, 0.07, 0.07, 'sine', x, i * 0.06);
          const k = Math.pow(1.1225, Math.min(e.combo || 0, 5)); this.tone(1320 * k, 1320 * k, 0.09, 0.1, 'triangle', x, 0.35); this.tone(1760 * k, 1760 * k, 0.28, 0.1, 'triangle', x, 0.42);
          break;
        }
        case 'neko': { const st = [1, 1.125, 1.26, 1.5, 1.68, 2], k = e.combo || 1, f = 1318.5 * st[(k - 1) % 6] * (k > 6 ? 2 : 1); this.tone(f, f, 0.4, 0.045, 'sine', 344); this.tone(f * 2.76, f * 2.76, 0.14, 0.012, 'sine', 344); break; }
        case 'boost': this.tone(660, 990, 0.1, 0.06, 'triangle', x); break;
        case 'holdArm': case 'holdTake': case 'holdSwap': case 'stockSel': this.tone(660, 880, 0.1, 0.08, 'triangle'); this.tone(1320, 1320, 0.14, 0.04, 'sine', undefined, 0.06); break;
        case 'stockFill': for (let i = 0; i < 6; i++) this.tone(rnd(240, 330) + i * 26, rnd(560, 760) + i * 26, 0.075, 0.08, 'sine', undefined, i * 0.065); break;
        case 'siren': { // 仮: 行列があふれそう。段階3は高く速く（間隔は CFG.queue.sirenGap、game 側が鳴らす時を決める）
          const hi = e.level >= 3 ? 1046.5 : 880, lo = hi * 0.75, d = e.level >= 3 ? 0.16 : 0.3, v = (e.level >= 3 ? 0.06 : 0.045) * (e.strong === false ? 0.55 : 1); // 段階が上がった直後（strong）は強く、そのあとは控えめ
          this.tone(lo, hi, d, v, 'triangle'); this.tone(hi, lo, d, v, 'triangle', undefined, d); break; }
        case 'overflow': this.tone(523, 131, 0.7, 0.12, 'sawtooth'); this.noise(0.4, 0.08, 'lowpass', 900, 1); break;
        case 'queueWarn': if (e.level === 1) this.tone(988, 988, 0.12, 0.05, 'triangle'); break;
        case 'leave': this.tone(420, 260, 0.25, 0.07, 'triangle', x); break;
        case 'fail': case 'full': this.tone(180, 120, 0.12, 0.1, 'triangle'); break;
        // 仮: 受け口からあふれた（ぽたっ、低め。サイレンとは別の音色）／いい匂いに入った・外れた（やわらかい2音）
        case 'spill': if (this.gate('spill', 160)) { this.tone(392 * m, 196 * m, 0.16, 0.08, 'sine', x); this.noise(0.08, 0.05, 'lowpass', 600, 1, x); } break;
        case 'aroma': if (e.on) { this.tone(659, 659, 0.3, 0.05, 'sine', undefined, 0); this.tone(988, 988, 0.4, 0.05, 'sine', undefined, 0.12); } else this.tone(659, 523, 0.25, 0.035, 'sine'); break;
        case 'rankUp':
          [784,988,1175,1568,1976,2349].forEach((f,i)=>this.tone(f,f,.24,.065,'triangle',undefined,.24+i*.075));
          break;
        case 'quota': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.25, 0.08, 'triangle', undefined, i * 0.07)); break;
        case 'gacha': case 'dayStart': [392, 494, 587, 784].forEach((f, i) => this.tone(f, f, 0.22, 0.1, 'triangle', undefined, i * 0.08)); break;
        case 'place': this.tone(220, 110, 0.1, 0.25, 'sine', x); this.noise(0.05, 0.2, 'highpass', 3000, 1, x); break;
        case 'tick': { const f = e.s <= 3 ? 1568 : 1175; if (e.met) this.tone(f * 0.5, f * 0.5, 0.14, 0.03, 'sine'); else this.tone(f, f, 0.09, e.s <= 3 ? 0.1 : 0.07, 'triangle'); break; }
        case 'dayEnd': this.tone(2350, 2350, 0.11, 0.08, 'sine'); this.tone(2350, 2280, 0.34, 0.08, 'sine', undefined, 0.15); break;
      }
    }
  }
}

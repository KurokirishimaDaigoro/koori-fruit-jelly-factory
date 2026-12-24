// こおりフルーツ工場 ゼリー版 — Web Audio + 生成した Foley / BGM。
// 素材の出典・編集内容は docs/SOUND-ASSETS.md。音声は同じディレクトリに置く。
const PM = [1, 1.1225, 1.2599, 1.4983, 1.6818], HARM = [1, 1.5, 2, 2.5, 3, 4];
const pm = t => PM[t] || 1;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const STEP = 60 / 96 / 4, LOOP = 40, LIMIT = 28, AHEAD = .18;
const CUTS = { // foley.wav の開始・長さ（秒）
  cut: [0,.219], chop: [.227,.287], crack: [.522,.409], chips: [.939,.166],
  jelly: [1.113,.437], wobble: [1.558,.195], straw: [1.761,.341], pop: [2.110,.085],
  gulp: [2.203,.160], glug: [2.371,.162], coin: [2.541,.430]
};
const GAP = { slice:.048, thump:.075, jelly:.085, jellyLand:.115, suckStart:.115, suckEnd:.08,
  clink:.12, frost:.15, thaw:.065, iceJelly:.10, iceSpill:.16, melt:.18, spill:.16 };
const GROUP = new Map([
  ['overflow','siren'],
  ['spill','queueWarn','tankFull'],
  ['match','sale','slice','neko','boost','quota','rankUp','dayStart','dayEnd','gacha','frozenDrop'],
  ['jelly','suckStart','suckEnd','thump','thaw','iceJelly','aroma','tick','place','full','fail',
   'leave','holdArm','holdTake','holdSwap','stockSel','stockFill','stockTake','coin'],
  ['jellyLand','clink','frost','melt','iceSpill']
].flatMap((keys,i) => keys.map(k => [k,i])));
const AUTO = new Set(['slice','jelly','jellyLand','suckStart','suckEnd']);
function gain(ac, out, level=1) {
  const g = ac.createGain(); g.gain.value = level; g.connect(out); return g;
}

export class Audio {
  constructor() {
    this.AC = null; this._muted = false; this.voices = new Set(); this.pending = [];
    this.last = new Map(); this.until = [0,0,0,0,0]; this.pos = 0; this.playing = false;
    this.met = false; this.rich = 0; this.day = null;
  }
  get muted() { return this._muted; }
  set muted(v) {
    this._muted = !!v;
    if (this.AC) {
      if (v) this.silence();
      this.master.gain.setTargetAtTime(v ? 0 : .86, this.AC.currentTime, .005);
    }
  }
  init() {
    if (this.AC) {
      if (['suspended','interrupted'].includes(this.AC.state)) this.AC.resume().catch(()=>{});
      return;
    }
    try {
      const ac = this.AC = new (globalThis.AudioContext || globalThis.webkitAudioContext)({latencyHint:'interactive'});
      const cp = ac.createDynamicsCompressor();
      cp.threshold.value = -13; cp.knee.value = 10; cp.ratio.value = 6;
      cp.attack.value = .003; cp.release.value = .14; cp.connect(ac.destination);
      this.master = gain(ac, cp, this.muted ? 0 : .86);
      this.bus = this.until.map(() => gain(ac,this.master));
      // 音の余韻だけを少量返す。警報・果肉などの直接音は通さない。
      this.room = ac.createBiquadFilter(); this.room.frequency.value = 3600;
      for (const [s,v] of [[.043,.11],[.093,.055],[.151,.03]]) {
        const d = ac.createDelay(.2); d.delayTime.value = s;
        this.room.connect(d); d.connect(gain(ac,this.master,v));
      }
      this.duck = gain(ac,this.master);
      this.bed = gain(ac,this.duck,.40);
      this.air = ac.createBiquadFilter(); this.air.type = 'highshelf';
      this.air.frequency.value = 1450; this.air.gain.value = -5; this.air.connect(this.bed);
      this.noiseBuf = ac.createBuffer(1,ac.sampleRate,ac.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for(let i=0;i<d.length;i++) d[i]=rnd(-1,1);
      globalThis.document?.addEventListener('visibilitychange',()=>{ if(document.hidden) this.silence(); });
      globalThis.addEventListener?.('pagehide',()=>this.silence());
      this.ready = Promise.all([this.load('foley.wav','fx'),this.load('factory.mp3','music')]);
      if (ac.state === 'suspended') ac.resume().catch(()=>{});
    } catch { this.AC?.close?.().catch(()=>{}); this.AC = null; }
  }
  async load(name,key) {
    try {
      const r = await fetch(new URL(name, import.meta.url));
      if (!r.ok) throw Error(String(r.status));
      const b = await this.AC.decodeAudioData(await r.arrayBuffer());
      if (b.duration < (key==='fx' ? 2.97 : LOOP-.002)) throw Error('short file');
      this[key] = b;
    } catch (err) { console.warn('[Koori] '+name+' を省略',err); }
  }
  stopBed() {
    if (!this.track) return;
    const now = this.AC.currentTime, {source,env,origin} = this.track;
    this.pos = Math.max(0, now-origin)%LOOP; this.track = null;
    env.gain.cancelScheduledValues(now); env.gain.setTargetAtTime(0,now,.012);
    source.stop(now+.075);
  }
  silence() {
    this.stopBed(); this.pending.length = 0; this.last.clear(); this.until.fill(0);
    for (const v of this.voices) this.stopVoice(v);
    this.playing = false;
  }
  background(st,now) {
    if (!this.music || !this.playing) return;
    const ac = this.AC;
    if (!this.track) {
      const source = ac.createBufferSource(), env = gain(ac,this.air,0);
      source.buffer = this.music; source.loop = true;
      // 一部の MP3 デコーダが残すエンコーダの先頭余白を除く。
      source.loopStart = this.music.duration > LOOP+.022 ? 1105/48000 : 0;
      source.loopEnd = source.loopStart + LOOP;
      source.connect(env); source.start(now,source.loopStart+this.pos);
      source.onended = () => { source.disconnect(); env.disconnect(); };
      this.track = {source,env,origin:now-this.pos,renew:-1};
    }
    // フレームが途切れても、大きな音が残らないよう予約を短く更新。
    const tr = this.track;
    if (now-tr.renew >= .06) {
      tr.renew = now;
      const g = tr.env.gain;
      g.cancelScheduledValues(now); g.setTargetAtTime(1,now,.022);
      g.setTargetAtTime(0,now+.16,.014);
    }
    if (this.nextMix > now) return;
    this.nextMix = now+.10;
    const n = Object.values(st.own || {}).reduce((a,b)=>a+(Number(b)||0),0);
    this.rich = Math.min(n,5);
    const danger = st.queueLv >= 2, busy = st.combo >= 3;
    const air = -5 + this.rich + (this.met?3:0) + (busy?2:0) + (danger?3:0) + (st.fest?1:0);
    this.air.gain.setTargetAtTime(air,now,.18);
    this.bed.gain.setTargetAtTime((this.met ? .48 : .40)*(danger ? .82 : 1),now,.12);
  }
  stopVoice(v) {
    const now = this.AC.currentTime;
    v.g.gain.cancelScheduledValues(now);
    v.g.gain.setTargetAtTime(0,now,.002);
    v.src.stop(now+.01); this.voices.delete(v);
  }
  // 音源を作る前に枠を確保。操作音・販売・警報を優先する。
  voice(at,priority) {
    const now = this.AC.currentTime;
    if (this.voices.size >= LIMIT) {
      let victim;
      for (const v of this.voices) if (!victim || v.priority>victim.priority) victim=v;
      if (priority>victim.priority || (priority===victim.priority && priority>=3)) return false;
      this.stopVoice(victim);
    }
    return at >= now-.055;
  }
  route(src,endNode,at,dur,volume,x,wet,sample=false) {
    const ac=this.AC, g=ac.createGain(), p=this.priority;
    const vol=Math.max(.0002,volume*this.level);
    g.gain.value=sample ? vol : .0001;
    if (!sample) {
      g.gain.setValueAtTime(.0001,at);
      g.gain.exponentialRampToValueAtTime(vol,at+.005);
      g.gain.exponentialRampToValueAtTime(.0001,at+dur);
    }
    endNode.connect(g);
    let out=g;
    if (Number.isFinite(x) && ac.createStereoPanner) {
      out=ac.createStereoPanner(); out.pan.value=clamp((x-180)/180,-1,1)*.67; g.connect(out);
    }
    out.connect(this.bus[p]); if (wet && p>=2) out.connect(this.room);
    const v={src,g,priority:p};
    this.voices.add(v);
    src.onended=()=>{this.voices.delete(v); src.disconnect(); g.disconnect(); out.disconnect();};
    src.stop(at+dur);
  }
  later(delay,fn) {
    const at=this.when+(delay||0);
    if (at<=this.AC.currentTime+AHEAD) { fn(at); return; }
    if (this.pending.length>=48) {
      const i=this.pending.findIndex(job=>job.p>this.priority);
      if(i<0) return;
      this.pending.splice(i,1);
    }
    this.pending.push({at,fn,p:this.priority,level:this.level});
  }
  tone(f0,f1,dur,vol,type,x,delay) {
    this.later(delay,at=>{
      if (!this.voice(at,this.priority)) return;
      const o=this.AC.createOscillator(); o.type=type||'sine';
      o.frequency.setValueAtTime(f0,at);
      if (f1!==f0) o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),at+dur);
      o.start(at); this.route(o,o,at,dur,vol,x,true);
    });
  }
  noise(dur,vol,ft,f0,q,x,delay,f1) {
    this.later(delay,at=>{
      if (!this.voice(at,this.priority)) return;
      const ac=this.AC, s=ac.createBufferSource(), fl=ac.createBiquadFilter();
      s.buffer=this.noiseBuf; s.loop=true; fl.type=ft; fl.frequency.setValueAtTime(f0,at);
      if(f1) fl.frequency.exponentialRampToValueAtTime(f1,at+dur);
      fl.Q.value=q||1; s.connect(fl); s.start(at,Math.random()*.8);
      this.route(s,fl,at,dur,vol,x,false);
    });
  }
  sample(name,vol,x,rate=1,delay=0) {
    if (!this.fx) return;
    const [start,len]=CUTS[name];
    this.later(delay,at=>{
      if(!this.voice(at,this.priority)) return;
      const s=this.AC.createBufferSource(); s.buffer=this.fx; s.playbackRate.value=rate;
      s.start(at,start); this.route(s,s,at,len/rate,vol,x,name==='coin'||name==='chips',true);
    });
  }
  mix(now) {
    const active = this.until.findIndex(t=>t>now);
    if (active===this.active) return;
    this.active=active;
    this.duck.gain.setTargetAtTime(active===0 ? .52 : active===1 ? .72 : 1,now,.035);
    this.bus.forEach((b,i)=>{
      const v=active<0 || i<=active ? 1 : i===2 ? .76 : i===1 ? .70 : active<=1 ? .29 : .54;
      b.gain.setTargetAtTime(v,now,v<1 ? .008 : .07);
    });
  }
  onEvents(evs=[],st={}) {
    const ac=this.AC;
    if (!ac || globalThis.document?.hidden) return;
    const now=ac.currentTime;
    const reset=evs.some(e=>e.type==='dayStart') || (st.day!=null && st.day!==this.day);
    if (reset) {
      this.silence(); this.met=false; this.pos=0; this.nextMix=0; this.day=st.day;
    }
    if (evs.some(e=>e.type==='quota'||(e.type==='tick' && e.met))) this.met=true;
    if(this.muted) return;
    if(this.playing && !st.playing) this.silence();
    this.playing=!!st.playing;
    this.background(st,now);
    for(let i=this.pending.length-1;i>=0;i--){
      const job=this.pending[i];
      if(job.at>now+AHEAD) continue;
      this.pending.splice(i,1);
      if(job.at<now-.055) continue;
      this.priority=job.p; this.level=job.level; job.fn(Math.max(now,job.at));
    }
    for(const e of evs) {
      const k=e.type, p=GROUP.get(k);
      if(p===undefined || (k==='queueWarn' && e.level!==1) || (k==='tankFull' && !e.on)) continue;
      const manual=k==='slice' && e.kick==='player';
      if(GAP[k] && !manual) {
        const id=k==='slice' && e.frozen ? 'iceCut' : k==='spill' && e.sec===0 ? 'drip' : k;
        if(now-(this.last.get(id)??-1)<GAP[k]) continue;
        this.last.set(id,now);
      }
      const toBeat=this.track ? (STEP-(now-this.track.origin)%STEP)%STEP : 0;
      this.when=now+(AUTO.has(k) && !manual && toBeat<=.085 ? toBeat : 0);
      this.priority=p;
      this.level=p<=2 ? 1 : rnd(.88,1);
      if (k==='spill' && e.sec===0) this.priority=4;
      const hold=k==='siren' ? (e.level>=3 ? .33 : .61) : k==='overflow' ? .7 :k==='sale' ? .5 : .12;
      this.until[this.priority]=Math.max(this.until[this.priority],this.when+hold);
      this.cue(e,st);
    }
    this.mix(now);
  }
  // 既存の操作音・節目の音型を維持し、Foley と重なる帯域を抑える。
  cue(e,st) {
    const m=pm(e.t), x=e.x, rate=rnd(.94,1.05), size=clamp(.52+(e.vol??.55)*.48,.52,1.18);
    switch(e.type) {
      case 'slice': {
        const strength=clamp((e.r??12)/14,.67,1.12);
        const k=this.fx ? .44 : 1;
        if (e.frozen) {
          this.sample('crack',.50*strength,x,rate);
          this.noise(.05,.32*k,'highpass',4200*m,1,x);
          this.tone(190*m,90*m,.07,.18,'sine',x,.005);
          for(let i=0;i<(this.fx?2:5);i++) {
            const f=1046.5*m*HARM[i];
            this.tone(f,f*.995,rnd(.12,.27),.033,'sine',x,.02+i*.045);
          }
        } else {
          this.sample(Math.random()<.5?'cut':'chop',.62*strength,x,rate);
          this.noise(.08,.24*k,'highpass',2600*m,1,x);
          this.noise(.18,.36*k,'bandpass',760*m,1.3,x,.02,280*m);
          this.tone(150*m,68*m,.10,.21,'sine',x,.035);
          this.tone(523.25*m,523.25*m,.22,.058,'triangle',x,.03);
        }
        break;
      }
      case 'jelly':
        this.sample('jelly',.46*size,x,rate*1.21);
        if(this.rich>=3) this.sample('pop',.105*size,x,rate,.075);
        this.tone(261.6*m,392*m,.1,.106*size,'sine',x);
        this.noise(.12,.064,'lowpass',700*m,2,x);
        break;
      case 'jellyLand':
        this.sample(e.ice?'chips':'wobble',.155*size,x,rate);
        this.tone(196*m,150*m,.14,.066*size,'sine',x);
        this.tone(392*m,330*m,.09,.028*size,'sine',x,.02);
        break;
      case 'suckStart':
        this.sample('straw',.56*size,x,rate*1.28);
        if(e.ice || this.rich>=5) this.sample('chips',.095,x,rate,.05);
        this.tone(330*m,880*m,.16,this.fx ? .034 : .065,'sine',x);
        this.noise(.14,.04,'bandpass',1400*m,3,x,0,2600*m);
        break;
      case 'suckEnd':
        this.sample(e.ice?'chips':'pop',.19,x,rate);
        this.tone(1046*m,1046*m,.08,.034,'triangle',x);
        break;
      case 'thump': {
        const k=clamp(.77+(e.power||1)*.12,.8,1.25);
        this.tone(130.8*m,65*m,.08,.14*k,'sine',x);
        this.noise(.05,.086*k,'lowpass',520*m,1,x);
        if(this.rich>=2) this.sample('pop',.09,x,rate*.77);
        break;
      }
      case 'sale': {
        this.sample('gulp',.33,x,rate);
        this.sample('glug',.27,x,rate*1.09,.14);
        const k=Math.pow(1.1225,Math.min(e.combo||0,5));
        this.sample('coin',e.tier===-1 ? .41 : .68,x,1+(k-1)*.27,.34);
        if(e.tier===2) this.sample('chips',.29,x,rate,.23);
        if(e.rush>1 || st.combo>=3 || this.rich>=4) this.sample('coin',.33,x,rate,.48);
        for(let i=0;i<(this.fx?2:5);i++)
          this.tone(rnd(240,330)+i*30,rnd(560,760)+i*30,.07,this.fx ? .03 : .07,'sine',x,i*.06);
        this.tone(1320*k,1320*k,.09,.081,'triangle',x,.35);
        this.tone(1760*k,1760*k,.28,.081,'triangle',x,.42);
        break;
      }
      case 'spill':
        this.sample('wobble',e.sec===0 ? .10 : .33,x,rate*.78);
        this.tone(392*m,196*m,.16,e.sec===0 ? .026 : .10,'sine',x);
        if(e.sec!==0) this.noise(.08,.05,'lowpass',600,1,x);
        break;
      case 'siren': {
        // 間隔はゲーム側が決定。三角波の上昇・下降を帯域ノイズで縁取る。
        const high=e.level>=3, hi=high?1140:930, lo=hi*.72, d=high ? .16 : .30;
        const v=(high ? .097 : .077)*(e.strong===false ? .55 : 1);
        this.tone(lo,hi,d,v,'triangle'); this.tone(hi,lo,d,v,'triangle',undefined,d);
        this.noise(d,v*.54,'bandpass',lo*2,4,undefined,0,hi*2);
        break;
      }
      case 'thaw': case 'frozenDrop':
        this.sample(e.type==='thaw'?'crack':'chips',.32,x,rate);
        this.noise(.04,.14,'highpass',4500,1,x);
        for(let i=0;i<3;i++){
          const f=1046.5*m*HARM[i+1];
          this.tone(f,f*.99,rnd(.1,.24),.028,'sine',x,i*.05);
        }
        break;
      case 'clink': case 'iceSpill': case 'melt': {
        this.sample(e.type==='melt'?'pop':'chips',.17,x,rate);
        const f=2093*m; this.tone(f,f*.995,.24,e.type==='clink' ? .045 : .022,'sine',x);
        break;
      }
      case 'stockTake': case 'tankFull':
        this.sample('pop',.22,x,rate);
        this.tone(1046*m,1046*m,.08,.04,'triangle',x);
        break;
      case 'coin':
        if(this.fx) this.sample('coin',.50,x,rate);
        else this.tone(1320,1320,.14,.04,'sine');
        break;
      case 'match': {
        const s=[1,1.1225,1.2599,1.4983,1.6818,2,2.245];
        for(let i=0;i<Math.min(e.n,7);i++) {
          const f=523.25*m*s[i];
          this.tone(f,f,.2,e.big ? .097 : .078,'triangle',x,i*.055);
        }
        this.noise(.1,.063,'bandpass',1800*m,2,x);
        if(e.big || this.rich>=1) this.sample('chips',e.big ? .32 : .108,x,rate);
        break;
      }
      case 'dayEnd':
        if(e.overflow) break; // 同時の overflow を優先
        if(e.cleared) {
          this.sample('coin',.45,x,rate);
          this.tone(2350,2350,.11,.072,'sine');
          this.tone(2350,2280,.34,.072,'sine',undefined,.15);
        } else this.tone(523,131,.7,.09,'triangle');
        break;
      case 'frost': this.noise(0.09, 0.05, 'highpass', 5200, 1, x); this.tone(2600, 3100, 0.12, 0.018, 'sine', x, 0.02); break;
      case 'iceJelly': this.tone(1568 * m, 1568 * m, 0.2, 0.05, 'sine', x); break;
      case 'neko': { const st = [1, 1.125, 1.26, 1.5, 1.68, 2], k = e.combo || 1, f = 1318.5 * st[(k - 1) % 6] * (k > 6 ? 2 : 1); this.tone(f, f, 0.4, 0.045, 'sine', 344); this.tone(f * 2.76, f * 2.76, 0.14, 0.012, 'sine', 344); break; }
      case 'boost': this.tone(660, 990, 0.1, 0.06, 'triangle', x); break;
      case 'holdArm': case 'holdTake': case 'holdSwap': case 'stockSel': this.tone(660, 880, 0.1, 0.08, 'triangle'); this.tone(1320, 1320, 0.14, 0.04, 'sine', undefined, 0.06); break;
      case 'stockFill': for (let i = 0; i < 6; i++) this.tone(rnd(240, 330) + i * 26, rnd(560, 760) + i * 26, 0.075, 0.08, 'sine', undefined, i * 0.065); break;
      case 'overflow': this.tone(523, 131, 0.7, 0.12, 'sawtooth'); this.noise(0.4, 0.08, 'lowpass', 900, 1); break;
      case 'queueWarn': if (e.level === 1) this.tone(988, 988, 0.12, 0.05, 'triangle'); break;
      case 'leave': this.tone(420, 260, 0.25, 0.07, 'triangle', x); break;
      case 'fail': case 'full': this.tone(180, 120, 0.12, 0.1, 'triangle'); break;
      case 'aroma': if (e.on) { this.tone(659, 659, 0.3, 0.05, 'sine', undefined, 0); this.tone(988, 988, 0.4, 0.05, 'sine', undefined, 0.12); } else this.tone(659, 523, 0.25, 0.035, 'sine'); break;
      case 'rankUp':
        this.sample('coin',.45,x,rate,.21);
        [784,988,1175,1568,1976,2349].forEach((f,i)=>this.tone(f,f,.24,.065,'triangle',undefined,.24+i*.075));
        break;
      case 'quota': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.25, 0.08, 'triangle', undefined, i * 0.07)); break;
      case 'gacha': case 'dayStart': [392, 494, 587, 784].forEach((f, i) => this.tone(f, f, 0.22, 0.1, 'triangle', undefined, i * 0.08)); break;
      case 'place': this.tone(220, 110, 0.1, 0.25, 'sine', x); this.noise(0.05, 0.2, 'highpass', 3000, 1, x); break;
      case 'tick': { const f = e.s <= 3 ? 1568 : 1175; if (e.met) this.tone(f * 0.5, f * 0.5, 0.14, 0.03, 'sine'); else this.tone(f, f, 0.09, e.s <= 3 ? 0.1 : 0.07, 'triangle'); break; }
    }
  }
}

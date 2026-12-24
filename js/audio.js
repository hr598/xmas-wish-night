// 背景音乐（Christmas Lights · TRG Banks，CC0）与 Web Audio 合成音效
const BELL_NOTES = [1568, 1760, 1976, 2349, 2637, 3136, 3520, 3951];
const SPARKLE_NOTES = [1046.5, 1318.5, 1568, 2093, 2637, 3136, 4186];

function setExpRamp(param, value, time) {
  param.cancelScheduledValues(time);
  param.setValueAtTime(Math.max(0.0001, param.value), time);
  param.exponentialRampToValueAtTime(Math.max(0.0001, value), time);
}

export class AudioEngine {
  constructor() {
    this.audio = document.getElementById('bgm');
    this.playing = false;
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this._fadeTimer = null;
    this._baseVolume = 0.58;
    if (this.audio) {
      this.audio.loop = true;
      this.audio.volume = 0;
      this.audio.addEventListener('error', () => {
        this.playing = false;
        if (this.onStateChange) this.onStateChange(false);
      });
    }
  }

  /** 必须在用户手势里调用一次，解锁 Web Audio */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  _fadeTo(target, ms) {
    if (!this.audio) return;
    clearInterval(this._fadeTimer);
    const start = this.audio.volume;
    const t0 = performance.now();
    this._fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      this.audio.volume = Math.min(1, Math.max(0, start + (target - start) * k));
      if (k >= 1) clearInterval(this._fadeTimer);
    }, 40);
  }

  async startMusic() {
    if (!this.audio) return false;
    try {
      if (this.audio.readyState === 0) this.audio.load();
      this.audio.volume = Math.max(this.audio.volume, 0.001);
      await this.audio.play();
      this.playing = true;
      this._fadeTo(this._baseVolume, 1400);
      if (this.onStateChange) this.onStateChange(true);
      return true;
    } catch (err) {
      console.warn('[audio] play failed', err);
      this.playing = false;
      if (this.onStateChange) this.onStateChange(false);
      return false;
    }
  }

  pauseMusic() {
    if (!this.audio) return;
    this.playing = false;
    this._fadeTo(0, 380);
    setTimeout(() => {
      if (!this.playing) this.audio.pause();
    }, 420);
    if (this.onStateChange) this.onStateChange(false);
  }

  toggleMusic() {
    this.unlock();
    if (this.playing) { this.pauseMusic(); return false; }
    this.startMusic();
    return true;
  }

  setPlaying(on) {
    if (on) this.startMusic(); else this.pauseMusic();
  }

  _panner() {
    const ctx = this.ctx;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.random() * 0.9 - 0.45;
      p.connect(this.master);
      return p;
    }
    return this.master;
  }

  _bell(freq, when, level = 0.1, decay = 1.8) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const out = this._panner();
    const partials = [[1, 1, 1], [2.01, 0.42, 0.72], [2.76, 0.28, 0.55], [5.4, 0.16, 0.34], [8.9, 0.06, 0.2]];
    for (const [ratio, amp, d] of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;
      const peak = level * amp;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(peak, when + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.25, decay * d));
      osc.connect(g); g.connect(out);
      osc.start(when); osc.stop(when + decay + 0.1);
    }
  }

  /** 铃铛叮当 */
  playChimes(count = 8, spread = 0.12) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.03;
    let last = 0;
    for (let i = 0; i < count; i += 1) {
      let idx = Math.floor(Math.random() * BELL_NOTES.length);
      if (idx === last) idx = (idx + 2) % BELL_NOTES.length;
      last = idx;
      const freq = BELL_NOTES[idx];
      this._bell(freq, t + i * spread + Math.random() * 0.04, 0.055 + Math.random() * 0.035, 1.35 + Math.random() * 0.7);
    }
  }

  /** 风吹过：滤波白噪声 */
  playWind(duration = 2.6) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (!this.noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 3);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    const t = ctx.currentTime + 0.02;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.exponentialRampToValueAtTime(1250, t + 0.55);
    filter.frequency.exponentialRampToValueAtTime(520, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.38);
    g.gain.exponentialRampToValueAtTime(0.08, t + duration * 0.62);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + duration + 0.1);
  }

  _pluck(freq, when, level = 0.05, decay = 0.7, type = 'sine') {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(level, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    osc.connect(g); g.connect(this._panner());
    osc.start(when); osc.stop(when + decay + 0.05);
  }

  /** 彩灯亮起：上行闪光琶音 */
  playSparkle() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.02;
    const seq = [0, 2, 4, 5, 4, 6, 7, 6];
    seq.forEach((s, i) => {
      this._pluck(SPARKLE_NOTES[s % SPARKLE_NOTES.length], t + i * 0.085, 0.045, 0.85, 'sine');
    });
    this._bell(2637, t + 0.72, 0.045, 1.4);
  }

  /** 星星绽放：暖色铺底 + 高音铃 */
  playStarBloom() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.03;
    const chord = [261.63, 392.0, 523.25, 659.25, 783.99, 987.77];
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i < 2 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      const peak = 0.055 / (1 + i * 0.22);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.35 + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 3.4);
    });
    for (let i = 0; i < 7; i += 1) {
      this._bell(BELL_NOTES[(i * 2 + 1) % BELL_NOTES.length] * 1.0, t + 0.18 + i * 0.11, 0.05, 2.1);
    }
  }

  /** 落雪：轻盈的高音 */
  playSnow() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.02;
    const notes = [1568, 1976, 2349, 2637, 3136, 2637, 2349, 3136, 3951];
    notes.forEach((f, i) => {
      this._pluck(f, t + i * 0.12, 0.04, 1.1, 'sine');
    });
  }

  /** 暂降背景音乐音量，给致敬军号让路 */
  duckFor(ms = 5000, level = 0.25) {
    if (!this.audio || !this.playing) return;
    this._fadeTo(this._baseVolume * level, 260);
    clearTimeout(this._duckTimer);
    this._duckTimer = setTimeout(() => {
      if (this.playing) this._fadeTo(this._baseVolume, 900);
    }, ms);
  }

  /** 长津湖 · 致敬：合成军号冲锋号 + 鼓点 */
  playSalute() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.06;
    const motif = [
      [392, 0, 0.26], [523.25, 0.26, 0.26], [659.25, 0.52, 0.26], [783.99, 0.78, 0.62],
      [659.25, 1.44, 0.22], [783.99, 1.66, 0.22], [1046.5, 1.88, 0.78],
      [783.99, 2.72, 0.26], [659.25, 2.98, 0.26], [523.25, 3.24, 0.3], [783.99, 3.56, 0.95],
    ];
    for (const [freq, off, dur] of motif) {
      const o1 = ctx.createOscillator(); const o2 = ctx.createOscillator();
      const f = ctx.createBiquadFilter(); const g = ctx.createGain();
      o1.type = 'sawtooth'; o2.type = 'triangle';
      o1.frequency.value = freq; o2.frequency.value = freq * 1.003;
      f.type = 'lowpass'; f.frequency.value = 1900; f.Q.value = 0.8;
      g.gain.setValueAtTime(0, t + off);
      g.gain.linearRampToValueAtTime(0.052, t + off + 0.04);
      g.gain.setValueAtTime(0.052, t + off + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + off + dur);
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.master);
      o1.start(t + off); o2.start(t + off); o1.stop(t + off + dur + 0.05); o2.stop(t + off + dur + 0.05);
    }
    // 鼓点
    for (let i = 0; i < 8; i += 1) {
      const when = t + i * 0.42;
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(86, when);
      o.frequency.exponentialRampToValueAtTime(42, when + 0.18);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(0.13, when + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.36);
      o.connect(g); g.connect(this.master);
      o.start(when); o.stop(when + 0.4);
    }
    this._bell(1568, t + 0.02, 0.03, 2.2);
    this._bell(2093, t + 4.5, 0.04, 2.6);
    this.duckFor(5100, 0.22);
  }

  /** 开场：一声轻铃 */
  playGreet() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.05;
    this._bell(1568, t, 0.05, 1.9);
    this._bell(2349, t + 0.16, 0.04, 1.7);
  }
}

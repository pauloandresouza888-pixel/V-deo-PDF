// Efeitos sonoros sintetizados com WebAudio (sem arquivos de áudio).

const N = (semi) => 440 * Math.pow(2, semi / 12);

class AudioManager {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.musicOn = false;
    this.master = null;
    this.musicTimer = null;
    this.step = 0;
    this.rain = null;
  }

  /** Deve ser chamado após um gesto do usuário. */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    } catch { this.ctx = null; }
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!on) { this.setMusic(false); this.setRain(0); }
  }

  /** Chuva contínua (0 = silêncio). `muffled` abafa o som quando o jogador está em casa. */
  setRain(level, muffled = false) {
    if (!this.ctx || !this.enabled) level = 0;
    if (!this.rain && level > 0.01 && this.ctx) {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 600;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
      const g = this.ctx.createGain(); g.gain.value = 0;
      src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(this.master);
      src.start();
      this.rain = { src, lp, g };
    }
    if (!this.rain) return;
    const t = this.ctx.currentTime;
    this.rain.g.gain.setTargetAtTime(level * (muffled ? 0.03 : 0.085), t, 0.5);
    this.rain.lp.frequency.setTargetAtTime(muffled ? 650 : 3400, t, 0.5);
  }

  setMusic(on) {
    this.musicOn = !!on && this.enabled;
    clearInterval(this.musicTimer);
    this.musicTimer = null;
    if (this.musicOn && this.ctx) this.musicTimer = setInterval(() => this._musicTick(), 420);
  }

  _tone(freq, dur, { type = 'sine', vol = 0.25, at = 0, slide = 0, attack = 0.005 } = {}) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  _noise(dur, { vol = 0.12, at = 0, freq = 1200 } = {}) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime + at;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0);
  }

  play(name) {
    if (!this.ctx || !this.enabled) return;
    switch (name) {
      case 'click': this._tone(660, 0.05, { type: 'triangle', vol: 0.12 }); break;
      case 'pop': this._tone(520, 0.07, { type: 'sine', vol: 0.18, slide: 1.6 }); break;
      case 'step': this._noise(0.05, { vol: 0.035, freq: 500 }); break;
      case 'coin':
        this._tone(N(7), 0.08, { type: 'square', vol: 0.09 });
        this._tone(N(12), 0.22, { type: 'square', vol: 0.09, at: 0.07 });
        break;
      case 'buy': this._tone(N(4), 0.07, { type: 'triangle', vol: 0.16 }); this._tone(N(9), 0.12, { type: 'triangle', vol: 0.16, at: 0.06 }); break;
      case 'success':
        [0, 4, 7, 12].forEach((s, i) => this._tone(N(s), 0.16, { type: 'triangle', vol: 0.16, at: i * 0.07 }));
        break;
      case 'levelup':
        [0, 4, 7, 12, 16, 19].forEach((s, i) => this._tone(N(s), 0.2, { type: 'square', vol: 0.08, at: i * 0.08 }));
        break;
      case 'error': this._tone(200, 0.16, { type: 'sawtooth', vol: 0.1, slide: 0.7 }); break;
      case 'fail': this._tone(300, 0.14, { type: 'triangle', vol: 0.14, slide: 0.6 }); this._tone(220, 0.2, { type: 'triangle', vol: 0.14, at: 0.12, slide: 0.7 }); break;
      case 'chat': this._tone(880, 0.05, { type: 'sine', vol: 0.1 }); this._tone(1175, 0.07, { type: 'sine', vol: 0.1, at: 0.05 }); break;
      case 'notify': this._tone(N(9), 0.1, { type: 'sine', vol: 0.14 }); this._tone(N(5), 0.16, { type: 'sine', vol: 0.14, at: 0.1 }); break;
      case 'love': [0, 4, 7].forEach((s, i) => this._tone(N(s + 7), 0.3, { type: 'sine', vol: 0.13, at: i * 0.1 })); break;
      case 'kiss': this._tone(900, 0.09, { type: 'sine', vol: 0.14, slide: 1.8 }); break;
      case 'eat': this._noise(0.07, { vol: 0.1, freq: 900 }); this._noise(0.07, { vol: 0.1, freq: 700, at: 0.14 }); break;
      case 'water': this._noise(0.5, { vol: 0.06, freq: 2600 }); break;
      case 'snore': this._tone(110, 0.5, { type: 'sawtooth', vol: 0.04, slide: 0.8 }); break;
      case 'door': this._noise(0.12, { vol: 0.1, freq: 300 }); break;
      case 'place': this._tone(180, 0.09, { type: 'triangle', vol: 0.2, slide: 0.6 }); this._noise(0.05, { vol: 0.08, freq: 400 }); break;
      case 'sell': this._tone(N(12), 0.06, { type: 'square', vol: 0.07 }); this._tone(N(7), 0.12, { type: 'square', vol: 0.07, at: 0.06 }); break;
      case 'bell': this._tone(1568, 0.12, { type: 'sine', vol: 0.12 }); this._tone(2093, 0.22, { type: 'sine', vol: 0.12, at: 0.09 }); break;
      case 'car':
        this._noise(0.5, { vol: 0.07, freq: 220 });
        this._tone(440, 0.12, { type: 'square', vol: 0.06, at: 0.05 }); this._tone(554, 0.18, { type: 'square', vol: 0.06, at: 0.17 });
        break;
      case 'bark':
        this._tone(420, 0.09, { type: 'sawtooth', vol: 0.11, slide: 0.55 }); this._noise(0.06, { vol: 0.05, freq: 900 });
        this._tone(400, 0.1, { type: 'sawtooth', vol: 0.1, slide: 0.55, at: 0.15 });
        break;
      case 'meow':
        this._tone(620, 0.18, { type: 'triangle', vol: 0.11, slide: 1.45 }); this._tone(900, 0.24, { type: 'triangle', vol: 0.1, at: 0.16, slide: 0.6 });
        break;
      default: break;
    }
  }

  // Música ambiente generativa (pentatônica, suave)
  _musicTick() {
    if (!this.ctx || !this.musicOn) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const chords = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [5, 9, 12]];
    const step = this.step++;
    const chord = chords[Math.floor(step / 8) % chords.length];
    if (step % 8 === 0) {
      for (const s of chord) this._tone(N(s - 24), 3.2, { type: 'sine', vol: 0.05, attack: 0.6 });
    }
    if (Math.random() < 0.72) {
      const s = pickNote(chord, scale);
      this._tone(N(s), 0.9, { type: 'triangle', vol: 0.045, attack: 0.02 });
    }
    if (step % 4 === 2) this._tone(N(chord[0] - 12), 0.5, { type: 'sine', vol: 0.06 });
  }
}

function pickNote(chord, scale) {
  const pool = [...chord, ...scale.map((s) => s + 12)];
  return pool[Math.floor(Math.random() * pool.length)];
}

export const audio = new AudioManager();

/**
 * Áudio 100% sintetizado (sem arquivos): diesel, hidráulica e terra.
 * O motor responde ao acelerador e à carga; a hidráulica "chia" quando as
 * juntas se movem; a terra raspa quando a caçamba corta.
 *
 * Começa só depois do primeiro toque/tecla (política de autoplay dos browsers).
 */

export type AudioParams = {
  rpm: number // 0..1
  hydraulic: number // 0..1 (intensidade de movimento das juntas)
  digging: number // 0..1
  load: number // 0..1
}

export class MachineAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private engineGain: GainNode | null = null
  private engineFilter: BiquadFilterNode | null = null
  private oscMain: OscillatorNode | null = null
  private oscSub: OscillatorNode | null = null
  private oscHigh: OscillatorNode | null = null
  private clatterGain: GainNode | null = null
  private lfo: OscillatorNode | null = null
  private rumbleGain: GainNode | null = null
  private hydGain: GainNode | null = null
  private hydOsc: OscillatorNode | null = null
  private dirtGain: GainNode | null = null
  private noise: AudioBuffer | null = null
  private rainGain: GainNode | null = null

  started = false
  enabled = true
  /** avisa quando o contexto começa a rodar (para a partida do motor) */
  onRunning: (() => void) | null = null

  /** o contexto está rodando de verdade? (no iOS ele nasce suspenso) */
  get running() {
    return this.ctx?.state === 'running'
  }

  start() {
    if (this.started) return
    const Ctor = window.AudioContext || (window as any).webkitAudioContext
    if (!Ctor) return

    // iOS 17.5+: coloca a sessão em "playback" — o som deixa de ser cortado
    // pela chavinha de silencioso do iPhone.
    const session = (navigator as unknown as { audioSession?: { type?: string } }).audioSession
    if (session) {
      try {
        session.type = 'playback'
      } catch {
        /* versão antiga do Safari: segue o padrão */
      }
    }

    let ctx: AudioContext
    try {
      ctx = new Ctor({ latencyHint: 'interactive' })
    } catch {
      ctx = new Ctor()
    }
    this.ctx = ctx
    this.started = true
    // o iOS avisa quando sai de 'suspended'
    try {
      ctx.onstatechange = () => {
        if (ctx.state === 'running') this.onRunning?.()
      }
    } catch {
      /* nada */
    }

    // desbloqueio clássico do iOS: tocar um buffer mudo dentro do gesto
    try {
      const silent = ctx.createBufferSource()
      silent.buffer = ctx.createBuffer(1, 1, 22050)
      silent.connect(ctx.destination)
      silent.start(0)
    } catch {
      /* nada */
    }

    const master = ctx.createGain()
    master.gain.value = this.enabled ? 1 : 0
    master.connect(ctx.destination)
    this.master = master

    // ---------------- motor
    const engineGain = ctx.createGain()
    engineGain.gain.value = 0.05
    const engineFilter = ctx.createBiquadFilter()
    engineFilter.type = 'lowpass'
    engineFilter.frequency.value = 380
    engineFilter.Q.value = 0.8

    const oscMain = ctx.createOscillator()
    oscMain.type = 'sawtooth'
    oscMain.frequency.value = 48
    const oscSub = ctx.createOscillator()
    oscSub.type = 'square'
    oscSub.frequency.value = 24

    const subGain = ctx.createGain()
    subGain.gain.value = 0.45

    // harmônico médio: sem ele o motor some no alto-falante do celular
    const oscHigh = ctx.createOscillator()
    oscHigh.type = 'triangle'
    oscHigh.frequency.value = 160
    const highGain = ctx.createGain()
    highGain.gain.value = 0.32
    oscHigh.connect(highGain).connect(engineFilter)

    oscMain.connect(engineFilter)
    oscSub.connect(subGain).connect(engineFilter)
    engineFilter.connect(engineGain).connect(master)

    // "bater" do diesel: LFO modulando o ganho
    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 9
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.035
    lfo.connect(lfoGain).connect(engineGain.gain)

    oscMain.start()
    oscSub.start()
    oscHigh.start()
    lfo.start()

    // ---------------- ronco (ruído filtrado)
    const noiseBuf = this.noiseBuffer(ctx)
    const rumble = ctx.createBufferSource()
    rumble.buffer = noiseBuf
    rumble.loop = true
    const rumbleFilter = ctx.createBiquadFilter()
    rumbleFilter.type = 'bandpass'
    rumbleFilter.frequency.value = 150
    rumbleFilter.Q.value = 1.1
    const rumbleGain = ctx.createGain()
    rumbleGain.gain.value = 0.05
    rumble.connect(rumbleFilter).connect(rumbleGain).connect(master)
    rumble.start()

    // batida do diesel (ruído curto em 500 Hz): é o que se ouve de longe
    const clatter = ctx.createBufferSource()
    clatter.buffer = noiseBuf
    clatter.loop = true
    const clatterFilter = ctx.createBiquadFilter()
    clatterFilter.type = 'bandpass'
    clatterFilter.frequency.value = 520
    clatterFilter.Q.value = 1.2
    const clatterGain = ctx.createGain()
    clatterGain.gain.value = 0.025
    clatter.connect(clatterFilter).connect(clatterGain).connect(master)
    clatter.start()
    this.clatterGain = clatterGain
    this.oscHigh = oscHigh

    // ---------------- hidráulica
    const hydOsc = ctx.createOscillator()
    hydOsc.type = 'triangle'
    hydOsc.frequency.value = 820
    const hydFilter = ctx.createBiquadFilter()
    hydFilter.type = 'bandpass'
    hydFilter.frequency.value = 1100
    hydFilter.Q.value = 2.5
    const hydGain = ctx.createGain()
    hydGain.gain.value = 0
    hydOsc.connect(hydFilter).connect(hydGain).connect(master)
    hydOsc.start()

    // ---------------- terra
    const dirt = ctx.createBufferSource()
    dirt.buffer = noiseBuf
    dirt.loop = true
    const dirtFilter = ctx.createBiquadFilter()
    dirtFilter.type = 'lowpass'
    dirtFilter.frequency.value = 900
    const dirtGain = ctx.createGain()
    dirtGain.gain.value = 0
    dirt.connect(dirtFilter).connect(dirtGain).connect(master)
    dirt.start()

    this.engineGain = engineGain
    this.engineFilter = engineFilter
    this.oscMain = oscMain
    this.oscSub = oscSub
    this.lfo = lfo
    this.rumbleGain = rumbleGain
    this.hydGain = hydGain
    this.hydOsc = hydOsc
    // ---------------- chuva
    const rain = ctx.createBufferSource()
    rain.buffer = noiseBuf
    rain.loop = true
    rain.playbackRate.value = 1.6
    const rainFilter = ctx.createBiquadFilter()
    rainFilter.type = 'highpass'
    rainFilter.frequency.value = 1400
    const rainGain = ctx.createGain()
    rainGain.gain.value = 0
    rain.connect(rainFilter).connect(rainGain).connect(master)
    rain.start()
    this.rainGain = rainGain

    this.dirtGain = dirtGain
    this.noise = noiseBuf

    this.resumeIfNeeded()
  }

  /** iOS suspende o áudio ao trocar de app: pede o retorno no próximo toque */
  resumeIfNeeded() {
    const ctx = this.ctx
    if (!ctx) return
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => undefined)
    }
  }

  /** estado para o HUD: 'off' | 'suspenso' | 'rodando' */
  get state(): 'off' | 'suspenso' | 'rodando' {
    if (!this.ctx) return 'off'
    return this.ctx.state === 'running' ? 'rodando' : 'suspenso'
  }

  /**
   * Tenta de todo jeito deixar o áudio rodando — chamado em QUALQUER toque.
   * No iOS o contexto só sai de 'suspended' dentro de um gesto de verdade.
   */
  unlock() {
    this.start()
    const ctx = this.ctx
    if (!ctx) return this.state
    if (ctx.state === 'running') return this.state

    const fire = () => {
      try {
        this.probe()
        this.onRunning?.()
      } catch {
        /* nada */
      }
    }
    try {
      const res = ctx.resume()
      if (res && typeof res.then === 'function') res.then(fire).catch(() => undefined)
      else fire()
    } catch {
      /* nada */
    }
    return this.state
  }

  /** tom curtinho + buffer mudo: força o gráfico a renderizar no iOS */
  private probe() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 220
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    osc.connect(g).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.11)

    const silent = ctx.createBufferSource()
    silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
    silent.connect(ctx.destination)
    silent.start(0)
  }


  /** partida do motor: som curto e inconfundível quando o áudio destrava */
  crank() {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || !this.noise) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(180, t)
    bp.frequency.linearRampToValueAtTime(420, t + 0.5)
    bp.Q.value = 0.8
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.06)
    g.gain.setValueAtTime(0.22, t + 0.3)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
    src.connect(bp).connect(g).connect(master)
    src.start(t)
    src.stop(t + 0.62)

    const thump = ctx.createOscillator()
    thump.type = 'sawtooth'
    thump.frequency.setValueAtTime(28, t)
    thump.frequency.exponentialRampToValueAtTime(58, t + 0.45)
    const tg = ctx.createGain()
    tg.gain.setValueAtTime(0.0001, t)
    tg.gain.exponentialRampToValueAtTime(0.16, t + 0.05)
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
    thump.connect(tg).connect(master)
    thump.start(t)
    thump.stop(t + 0.58)
  }

  /** caminho alternativo quando o navegador bloqueia: retoma no gesto */
  forceResume() {
    const ctx = this.ctx
    if (!ctx) return
    const kick = () => {
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => undefined)
    }
    kick()
    setTimeout(kick, 120)
    setTimeout(kick, 400)
  }

  private noiseBuffer(ctx: AudioContext) {
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    let last = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.02 * white) / 1.02
      data[i] = last * 3.5
    }
    return buf
  }

  /**
   * Impacto de terra caindo (one-shot). `power` 0..1 controla volume/brilho.
   * Sinte: ruído em band-pass descendo + "thump" senoidal grave.
   */
  impact(power = 1) {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || !this.noise || !this.enabled) return
    const t = ctx.currentTime
    const amp = Math.max(0.05, Math.min(1, power))

    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = 0.7 + Math.random() * 0.5
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(520 + Math.random() * 320, t)
    bp.frequency.exponentialRampToValueAtTime(160, t + 0.3)
    bp.Q.value = 0.9
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.28 * amp, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32)
    src.connect(bp).connect(g).connect(master)
    src.start(t, Math.random() * 0.8)
    src.stop(t + 0.36)

    const thump = ctx.createOscillator()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(110, t)
    thump.frequency.exponentialRampToValueAtTime(42, t + 0.22)
    const tg = ctx.createGain()
    tg.gain.setValueAtTime(0.0001, t)
    tg.gain.exponentialRampToValueAtTime(0.32 * amp, t + 0.015)
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.26)
    thump.connect(tg).connect(master)
    thump.start(t)
    thump.stop(t + 0.3)
  }

  /** raspada metálica da caçamba (curta). */
  scrape(power = 1) {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || !this.noise || !this.enabled) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = 1.4 + Math.random() * 0.6
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1600
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.09 * power, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
    src.connect(hp).connect(g).connect(master)
    src.start(t, Math.random() * 1.2)
    src.stop(t + 0.2)
  }

  toggle() {
    this.enabled = !this.enabled
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? 1 : 0, this.ctx.currentTime, 0.08)
    }
    return this.enabled
  }

  /** volume da chuva 0..1 */
  setRain(level: number) {
    if (!this.ctx || !this.rainGain) return
    this.rainGain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.14, this.ctx.currentTime, 0.35)
  }

  update(p: AudioParams) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const set = (param: AudioParam | undefined | null, v: number, tc = 0.09) => {
      if (param) param.setTargetAtTime(v, t, tc)
    }

    const rpm = Number.isFinite(p.rpm) ? Math.max(0, Math.min(1, p.rpm)) : 0
    const f = 40 + rpm * 62
    set(this.oscMain?.frequency, f)
    set(this.oscSub?.frequency, f * 0.5)
    set(this.oscHigh?.frequency, f * 3.4)
    set(this.clatterGain?.gain, 0.02 + rpm * 0.06)
    set(this.lfo?.frequency, 6 + rpm * 14)
    set(this.engineFilter?.frequency, 420 + rpm * 1100)
    set(this.engineGain?.gain, 0.1 + rpm * 0.2)
    set(this.rumbleGain?.gain, 0.04 + rpm * 0.08)

    const hyd = Number.isFinite(p.hydraulic) ? Math.max(0, Math.min(1, p.hydraulic)) : 0
    const dug = Number.isFinite(p.digging) ? Math.max(0, Math.min(1, p.digging)) : 0
    set(this.hydGain?.gain, hyd * 0.05)
    set(this.hydOsc?.frequency, 720 + hyd * 480)
    set(this.dirtGain?.gain, dug * 0.14)
  }
}

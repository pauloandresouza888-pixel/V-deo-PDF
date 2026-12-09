/**
 * Áudio 100% sintetizado (sem arquivos de som): diesel de máquina pesada,
 * hidráulica trabalhando, esteira batendo no chão, terra sendo cortada e chuva.
 *
 * Modelo do motor — diesel 6 cilindros, 4 tempos:
 *   f0 (frequência de combustão) = rpm/60 × 3   →   ~42 a 96 Hz
 *   O que faz soar "máquina" e não "carro":
 *     • pulsos de combustão (oscilador + saturação) e não um dente-de-serra contínuo;
 *     • componente de meia ordem (f0/2) — o "potato-potato" do diesel grande;
 *     • ruído de escape modulado na própria frequência de combustão;
 *     • atrito mecânico em ~2,2 kHz e assobio de turbina;
 *     • filtro ressonante (Q alto) em vez de lowpass macio.
 *
 * Só começa depois do primeiro toque (política de autoplay dos navegadores).
 */

export type AudioParams = {
  rpm: number // 0..1
  hydraulic: number // 0..1 (intensidade de movimento das juntas)
  digging: number // 0..1
  load: number // 0..1
  speed?: number // m/s (negativo = ré)
  wheeled?: boolean // pá carregadeira (pneus) em vez de esteira
}

export class MachineAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private grainBuf: AudioBuffer | null = null

  // ---------------- motor (diesel)
  private engOsc = null as OscillatorNode | null // combustão (f0)
  private engOsc2 = null as OscillatorNode | null // 2ª harmônica
  private engSub = null as OscillatorNode | null // meia ordem — o "potato"
  private engLP = null as BiquadFilterNode | null // ressonância do escape
  private engGain = null as GainNode | null
  private pulseOsc = null as OscillatorNode | null // envelope dos pulsos
  private pulseAmt = null as GainNode | null
  private exGain = null as GainNode | null // ruído de escape
  private mechGain = null as GainNode | null // atrito mecânico
  private turboOsc = null as OscillatorNode | null
  private turboGain = null as GainNode | null
  private lopeGain = null as GainNode | null // irregularidade do ralenti

  // ---------------- hidráulica
  private hydOsc1 = null as OscillatorNode | null
  private hydOsc2 = null as OscillatorNode | null
  private hydGain = null as GainNode | null
  private reliefGain = null as GainNode | null

  // ---------------- chão / esteira
  private gravelGain = null as GainNode | null
  private wheelGain = null as GainNode | null

  // ---------------- terra
  private dirtGain = null as GainNode | null
  private cutFilter = null as BiquadFilterNode | null

  // ---------------- chuva
  private rainGain = null as GainNode | null

  // ---------------- agendadores (passos / grãos)
  private nextClank = 0
  private nextTread = 0
  private nextGrain = 0
  private nextStone = 0
  private nextBeep = 0
  private prevHyd = 0
  private hullPhase = 0

  /** ganho final — o mixer fica com pico ~0,4 e sobra pra tocar alto no celular */
  private static readonly LEVEL = 1.6

  started = false
  enabled = true
  /** avisa quando o contexto começa a rodar (para a partida do motor) */
  onRunning: (() => void) | null = null

  /** o contexto está rodando de verdade? (no iOS ele nasce suspenso) */
  get running() {
    return this.ctx?.state === 'running'
  }

  /** estado para o HUD: 'off' | 'suspenso' | 'rodando' */
  get state(): 'off' | 'suspenso' | 'rodando' {
    if (!this.ctx) return 'off'
    return this.ctx.state === 'running' ? 'rodando' : 'suspenso'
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
      silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
      silent.connect(ctx.destination)
      silent.start(0)
    } catch {
      /* nada */
    }

    const master = ctx.createGain()
    master.gain.value = this.enabled ? MachineAudio.LEVEL : 0
    master.connect(ctx.destination)
    this.master = master

    const noiseBuf = this.noiseBuffer(ctx)
    this.noise = noiseBuf

    // ======================================================== MOTOR DIESEL
    // soma dos cilindros → saturação → filtro ressonante → ganho
    const engSum = ctx.createGain()
    engSum.gain.value = 0.5

    const engOsc = ctx.createOscillator()
    engOsc.type = 'sawtooth'
    engOsc.frequency.value = 46

    const engOsc2 = ctx.createOscillator()
    engOsc2.type = 'square'
    engOsc2.frequency.value = 92
    const g2 = ctx.createGain()
    g2.gain.value = 0.28

    // meia ordem: a irregularidade que faz o diesel grande "galopar"
    const engSub = ctx.createOscillator()
    engSub.type = 'sine'
    engSub.frequency.value = 23
    const subGain = ctx.createGain()
    subGain.gain.value = 0.55

    engOsc.connect(engSum)
    engOsc2.connect(g2).connect(engSum)
    engSub.connect(subGain).connect(engSum)

    // saturação: é o que dá o "estalo" da combustão em vez de zumbido
    const shaper = ctx.createWaveShaper()
    const curve = new Float32Array(1024)
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1
      curve[i] = Math.tanh(x * 2.8) * 0.92
    }
    shaper.curve = curve
    shaper.oversample = '2x'

    const engLP = ctx.createBiquadFilter()
    engLP.type = 'lowpass'
    engLP.frequency.value = 420
    engLP.Q.value = 3.4 // ressonância = "bwwaah" do escapamento

    const engGain = ctx.createGain()
    engGain.gain.value = 0.16

    engSum.connect(shaper).connect(engLP).connect(engGain).connect(master)
    engOsc.start()
    engOsc2.start()
    engSub.start()

    // pulsos: ruído de escape modulado na frequência de combustão
    const pulseOsc = ctx.createOscillator()
    pulseOsc.type = 'sawtooth'
    pulseOsc.frequency.value = 46
    const pulseAmt = ctx.createGain()
    pulseAmt.gain.value = 0.03
    pulseOsc.connect(pulseAmt)

    const exhaust = ctx.createBufferSource()
    exhaust.buffer = noiseBuf
    exhaust.loop = true
    const exFilter = ctx.createBiquadFilter()
    exFilter.type = 'bandpass'
    exFilter.frequency.value = 165
    exFilter.Q.value = 1.6
    const exGain = ctx.createGain()
    exGain.gain.value = 0.035
    exhaust.connect(exFilter).connect(exGain).connect(engLP) // dentro da ressonância
    pulseAmt.connect(exGain.gain)
    exhaust.start()
    pulseOsc.start()

    // atrito mecânico (balancins, engrenagens): agudo e constante
    const mech = ctx.createBufferSource()
    mech.buffer = noiseBuf
    mech.loop = true
    const mechFilter = ctx.createBiquadFilter()
    mechFilter.type = 'bandpass'
    mechFilter.frequency.value = 2200
    mechFilter.Q.value = 0.7
    const mechGain = ctx.createGain()
    mechGain.gain.value = 0.012
    mech.connect(mechFilter).connect(mechGain).connect(master)
    mech.start()

    // turbina: assobio fino que sobe com a carga
    const turboOsc = ctx.createOscillator()
    turboOsc.type = 'sine'
    turboOsc.frequency.value = 2800
    const turboGain = ctx.createGain()
    turboGain.gain.value = 0.001
    turboOsc.connect(turboGain).connect(master)
    turboOsc.start()

    // irregularidade lenta do ralenti (o motor nunca fica perfeitamente igual)
    const lopeOsc = ctx.createOscillator()
    lopeOsc.type = 'sine'
    lopeOsc.frequency.value = 0.37
    const lopeGain = ctx.createGain()
    lopeGain.gain.value = 0.02
    lopeOsc.connect(lopeGain).connect(engGain.gain)
    lopeOsc.start()

    const idleOsc = ctx.createOscillator()
    idleOsc.type = 'sine'
    idleOsc.frequency.value = 5.4
    const idleGain = ctx.createGain()
    idleGain.gain.value = 0.012
    idleOsc.connect(idleGain).connect(engGain.gain)
    idleOsc.start()

    // ======================================================== HIDRÁULICA
    // bomba de pistão: dois tons próximos batendo entre si (efeito de batimento)
    const hydOsc1 = ctx.createOscillator()
    hydOsc1.type = 'triangle'
    hydOsc1.frequency.value = 1180
    const hydOsc2 = ctx.createOscillator()
    hydOsc2.type = 'sawtooth'
    hydOsc2.frequency.value = 1760
    const hydSum = ctx.createGain()
    hydSum.gain.value = 0.5
    const hydBP = ctx.createBiquadFilter()
    hydBP.type = 'bandpass'
    hydBP.frequency.value = 1450
    hydBP.Q.value = 6
    const hydGain = ctx.createGain()
    hydGain.gain.value = 0
    hydOsc1.connect(hydSum)
    hydOsc2.connect(hydSum)
    hydSum.connect(hydBP).connect(hydGain).connect(master)
    hydOsc1.start()
    hydOsc2.start()

    // válvula de alívio: chiado forte quando o cilindro chega no fim do curso
    const relief = ctx.createBufferSource()
    relief.buffer = noiseBuf
    relief.loop = true
    const reliefBP = ctx.createBiquadFilter()
    reliefBP.type = 'bandpass'
    reliefBP.frequency.value = 3100
    reliefBP.Q.value = 1.2
    const reliefGain = ctx.createGain()
    reliefGain.gain.value = 0
    relief.connect(reliefBP).connect(reliefGain).connect(master)
    relief.start()

    // ======================================================== CHÃO / ESTEIRA
    // atrito contínuo do material sob a máquina
    const gravel = ctx.createBufferSource()
    gravel.buffer = noiseBuf
    gravel.loop = true
    const gravelBP = ctx.createBiquadFilter()
    gravelBP.type = 'bandpass'
    gravelBP.frequency.value = 520
    gravelBP.Q.value = 0.9
    const gravelGain = ctx.createGain()
    gravelGain.gain.value = 0
    gravel.connect(gravelBP).connect(gravelGain).connect(master)
    gravel.start()

    // pneus (pá carregadeira): ruído mais grave e "borrachudo"
    const wheel = ctx.createBufferSource()
    wheel.buffer = noiseBuf
    wheel.loop = true
    wheel.playbackRate.value = 0.55
    const wheelLP = ctx.createBiquadFilter()
    wheelLP.type = 'lowpass'
    wheelLP.frequency.value = 640
    wheelLP.Q.value = 1.2
    const wheelGain = ctx.createGain()
    wheelGain.gain.value = 0
    wheel.connect(wheelLP).connect(wheelGain).connect(master)
    wheel.start()

    // ======================================================== TERRA
    const dirt = ctx.createBufferSource()
    dirt.buffer = noiseBuf
    dirt.loop = true
    dirt.playbackRate.value = 0.8
    const cutFilter = ctx.createBiquadFilter()
    cutFilter.type = 'bandpass'
    cutFilter.frequency.value = 780
    cutFilter.Q.value = 0.8
    const dirtGain = ctx.createGain()
    dirtGain.gain.value = 0
    dirt.connect(cutFilter).connect(dirtGain).connect(master)
    dirt.start()

    // ======================================================== CHUVA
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

    this.engOsc = engOsc
    this.engOsc2 = engOsc2
    this.engSub = engSub
    this.engLP = engLP
    this.engGain = engGain
    this.pulseOsc = pulseOsc
    this.pulseAmt = pulseAmt
    this.exGain = exGain
    this.mechGain = mechGain
    this.turboOsc = turboOsc
    this.turboGain = turboGain
    this.lopeGain = lopeGain
    this.hydOsc1 = hydOsc1
    this.hydOsc2 = hydOsc2
    this.hydGain = hydGain
    this.reliefGain = reliefGain
    this.gravelGain = gravelGain
    this.wheelGain = wheelGain
    this.dirtGain = dirtGain
    this.cutFilter = cutFilter
    this.rainGain = rainGain

    this.resumeIfNeeded()
  }

  /** iOS suspende o áudio ao trocar de app: pede o retorno no próximo toque */
  resumeIfNeeded() {
    const ctx = this.ctx
    if (!ctx) return
    if (ctx.state !== 'running') {
      const p = ctx.resume() as unknown as Promise<void> | undefined
      p?.catch?.(() => undefined)
    }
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

  /** partida do motor: arranque, três tentativas e o diesel pegando */
  crank(at?: number) {
    const ctx = this.ctx
    const master = this.master
    const noise = this.noise
    if (!ctx || !master || !noise || !this.enabled) return
    const t0 = at ?? ctx.currentTime

    // motor de arranque: chocalho irregular
    for (let i = 0; i < 9; i++) {
      const t = t0 + i * 0.075
      const src = ctx.createBufferSource()
      src.buffer = noise
      src.playbackRate.value = 1.1 + Math.random() * 0.4
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 700 + Math.random() * 500
      bp.Q.value = 1.4
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.07, t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06)
      src.connect(bp).connect(g).connect(master)
      src.start(t, Math.random() * 1.5)
      src.stop(t + 0.08)
    }

    // o diesel pegando: rotação subindo com pulsos
    const fire = t0 + 0.7
    const thump = ctx.createOscillator()
    thump.type = 'sawtooth'
    thump.frequency.setValueAtTime(26, fire)
    thump.frequency.exponentialRampToValueAtTime(48, fire + 0.5)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 320
    lp.Q.value = 2.5
    const tg = ctx.createGain()
    tg.gain.setValueAtTime(0.0001, fire)
    tg.gain.exponentialRampToValueAtTime(0.16, fire + 0.06)
    tg.gain.exponentialRampToValueAtTime(0.1, fire + 0.45)
    tg.gain.exponentialRampToValueAtTime(0.0001, fire + 0.75)
    thump.connect(lp).connect(tg).connect(master)
    thump.start(fire)
    thump.stop(fire + 0.8)

    // fumaça/escape na primeira acelerada
    const puff = ctx.createBufferSource()
    puff.buffer = noise
    puff.playbackRate.value = 0.6
    const pf = ctx.createBiquadFilter()
    pf.type = 'bandpass'
    pf.frequency.setValueAtTime(900, fire)
    pf.frequency.exponentialRampToValueAtTime(240, fire + 0.6)
    pf.Q.value = 0.8
    const pg = ctx.createGain()
    pg.gain.setValueAtTime(0.0001, fire)
    pg.gain.exponentialRampToValueAtTime(0.12, fire + 0.05)
    pg.gain.exponentialRampToValueAtTime(0.0001, fire + 0.7)
    puff.connect(pf).connect(pg).connect(master)
    puff.start(fire, Math.random())
    puff.stop(fire + 0.75)
  }

  /** batida de fim de curso do cilindro hidráulico */
  clunk(power = 0.6, at?: number) {
    const ctx = this.ctx
    const master = this.master
    const noise = this.noise
    if (!ctx || !master || !noise || !this.enabled) return
    const t = at ?? ctx.currentTime
    const amp = Math.max(0.1, Math.min(1, power))

    const src = ctx.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = 0.35
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(520, t)
    lp.frequency.exponentialRampToValueAtTime(150, t + 0.12)
    lp.Q.value = 2.2
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.22 * amp, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
    src.connect(lp).connect(g).connect(master)
    src.start(t, Math.random() * 1.4)
    src.stop(t + 0.18)

    const th = ctx.createOscillator()
    th.type = 'sine'
    th.frequency.setValueAtTime(90, t)
    th.frequency.exponentialRampToValueAtTime(38, t + 0.13)
    const tg = ctx.createGain()
    tg.gain.setValueAtTime(0.0001, t)
    tg.gain.exponentialRampToValueAtTime(0.2 * amp, t + 0.008)
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.17)
    th.connect(tg).connect(master)
    th.start(t)
    th.stop(t + 0.2)
  }

  /** caminho alternativo quando o navegador bloqueia: retoma no gesto */
  forceResume() {
    this.resumeIfNeeded()
    const ctx = this.ctx
    if (!ctx) return
    for (const ms of [0, 120, 400]) {
      setTimeout(() => {
        if (!this.enabled) return
        try {
          if (ctx.state !== 'running') {
            const p = ctx.resume() as unknown as Promise<void> | undefined
            p?.catch?.(() => undefined)
          }
        } catch {
          /* nada */
        }
      }, ms)
    }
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

  /** estalo de uma sapata da esteira batendo no chão */
  private clank(t: number, amp: number) {
    const ctx = this.ctx
    const master = this.master
    const noise = this.noise
    if (!ctx || !master || !noise) return
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = 0.85 + Math.random() * 0.5
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 420 + Math.random() * 420
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(amp, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055)
    src.connect(hp).connect(g).connect(master)
    src.start(t, Math.random() * 1.6)
    src.stop(t + 0.07)

    // o "tim" do metal do elo
    const ping = ctx.createOscillator()
    ping.type = 'triangle'
    ping.frequency.setValueAtTime(1700 + Math.random() * 900, t)
    const pg = ctx.createGain()
    pg.gain.setValueAtTime(0.0001, t)
    pg.gain.exponentialRampToValueAtTime(amp * 0.5, t + 0.003)
    pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.065)
    ping.connect(pg).connect(master)
    ping.start(t)
    ping.stop(t + 0.08)
  }

  /** grão de terra/torão se soltando */
  private grain(t: number, amp: number, bright = 1) {
    const ctx = this.ctx
    const master = this.master
    const noise = this.noise
    if (!ctx || !master || !noise) return
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = 1 + Math.random() * 1.4
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = (350 + Math.random() * 1500) * bright
    bp.Q.value = 1.4
    const g = ctx.createGain()
    const dur = 0.02 + Math.random() * 0.05
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(amp, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(bp).connect(g).connect(master)
    src.start(t, Math.random() * 1.7)
    src.stop(t + dur + 0.02)
  }

  /** pedra raspando na caçamba */
  private stone(t: number, amp: number) {
    const ctx = this.ctx
    const master = this.master
    const noise = this.noise
    if (!ctx || !master || !noise) return
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = 2 + Math.random()
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 2400 + Math.random() * 1200
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(amp, t + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
    src.connect(hp).connect(g).connect(master)
    src.start(t, Math.random() * 1.5)
    src.stop(t + 0.07)
  }

  /**
   * Impacto de terra caindo (one-shot). `power` 0..1 controla volume/brilho.
   * Sinte: corpo grave + grãos de terra se desfazendo.
   */
  impact(power = 1, at?: number) {
    const ctx = this.ctx
    const master = this.master
    const noise = this.noise
    if (!ctx || !master || !noise || !this.enabled) return
    const t = at ?? ctx.currentTime
    const amp = Math.max(0.05, Math.min(1, power))

    const src = ctx.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = 0.6 + Math.random() * 0.4
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(420 + Math.random() * 260, t)
    bp.frequency.exponentialRampToValueAtTime(140, t + 0.32)
    bp.Q.value = 0.8
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.26 * amp, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
    src.connect(bp).connect(g).connect(master)
    src.start(t, Math.random() * 0.7)
    src.stop(t + 0.38)

    const thump = ctx.createOscillator()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(96, t)
    thump.frequency.exponentialRampToValueAtTime(38, t + 0.24)
    const tg = ctx.createGain()
    tg.gain.setValueAtTime(0.0001, t)
    tg.gain.exponentialRampToValueAtTime(0.3 * amp, t + 0.015)
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28)
    thump.connect(tg).connect(master)
    thump.start(t)
    thump.stop(t + 0.3)

    // a terra continua escorrendo por um instante
    for (let i = 0; i < 7; i++) {
      this.grain(t + 0.05 + Math.random() * 0.45, 0.03 * amp + Math.random() * 0.03 * amp)
    }
  }

  /** raspada metálica da caçamba + terra correndo. */
  scrape(power = 1, at?: number) {
    const ctx = this.ctx
    const master = this.master
    const noise = this.noise
    if (!ctx || !master || !noise || !this.enabled) return
    const t = at ?? ctx.currentTime
    const amp = Math.max(0.05, Math.min(1, power))

    const src = ctx.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = 1.3 + Math.random() * 0.6
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(900, t)
    bp.frequency.exponentialRampToValueAtTime(2200, t + 0.2)
    bp.Q.value = 1.1
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.14 * amp, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24)
    src.connect(bp).connect(g).connect(master)
    src.start(t, Math.random() * 1.2)
    src.stop(t + 0.28)

    for (let i = 0; i < 4; i++) {
      this.grain(t + Math.random() * 0.22, 0.035 * amp, 1.2)
    }
  }

  toggle() {
    this.enabled = !this.enabled
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? MachineAudio.LEVEL : 0, this.ctx.currentTime, 0.08)
    }
    return this.enabled
  }

  /** volume da chuva 0..1 */
  setRain(level: number) {
    if (!this.ctx || !this.rainGain) return
    this.rainGain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.14, this.ctx.currentTime, 0.35)
  }

  update(p: AudioParams, now?: number) {
    const ctx = this.ctx
    if (!ctx) return
    const t = now ?? ctx.currentTime
    const set = (param: AudioParam | undefined | null, v: number, tc = 0.09) => {
      if (param && Number.isFinite(v)) param.setTargetAtTime(v, t, tc)
    }
    const cl = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)

    const rpm = cl(p.rpm)
    const load = cl(p.load)
    const hyd = cl(p.hydraulic)
    const dug = cl(p.digging)
    const speed = Number.isFinite(p.speed) ? Math.max(-4.5, Math.min(4.5, p.speed as number)) : 0
    const spd = Math.abs(speed)
    const wheeled = !!p.wheeled

    // ---------------------------------------------- motor
    // máquina de obra não fica em ralenti de carro: o acelerador fica puxado
    // (equivalente a ~1200 rpm parada, ~2000 rpm trabalhando)
    const rpmA = 0.32 + rpm * 0.68
    // f0 = combustões por segundo: 42 Hz no ralenti, ~96 Hz em plena carga
    const f0 = 42 + rpmA * 54
    set(this.engOsc?.frequency, f0, 0.06)
    set(this.engOsc2?.frequency, f0 * 2, 0.06)
    set(this.engSub?.frequency, f0 * 0.5, 0.06)
    set(this.pulseOsc?.frequency, f0, 0.06)

    // o filtro ressonante abre com o giro: no ralenti é abafado, na carga "abre o berro"
    set(this.engLP?.frequency, 240 + rpmA * 620 + load * 340, 0.1)
    set(this.engGain?.gain, 0.11 + rpmA * 0.13 + load * 0.04, 0.12)
    set(this.exGain?.gain, 0.022 + rpmA * 0.045 + load * 0.03, 0.12)
    set(this.pulseAmt?.gain, 0.022 + rpmA * 0.05, 0.12)
    set(this.mechGain?.gain, 0.014 + rpmA * 0.035, 0.12)
    set(this.turboGain?.gain, 0.002 + load * 0.007 + rpmA * 0.003, 0.14)
    set(this.turboOsc?.frequency, 2400 + rpmA * 2600, 0.2)
    set(this.lopeGain?.gain, 0.012 + (1 - rpmA) * 0.022, 0.3)

    // ---------------------------------------------- hidráulica
    set(this.hydGain?.gain, hyd * 0.08, 0.1)
    set(this.hydOsc1?.frequency, 1150 + hyd * 520, 0.12)
    set(this.hydOsc2?.frequency, 1720 + hyd * 780, 0.12)
    // alívio: quando a função está no talo, a válvula abre e chia
    set(this.reliefGain?.gain, hyd > 0.82 ? (hyd - 0.82) * 0.9 : 0, 0.06)

    // batida de fim de curso: o movimento parou de repente
    if (this.prevHyd > 0.18 && hyd < 0.06) this.clunk(0.45 + this.prevHyd * 0.4)
    this.prevHyd = hyd

    // ---------------------------------------------- chão
    set(this.gravelGain?.gain, wheeled ? 0 : spd * 0.05 + (spd > 0.2 ? 0.018 : 0), 0.12)
    set(this.wheelGain?.gain, wheeled ? spd * 0.085 : 0, 0.15)

    // ---------------------------------------------- terra
    set(this.dirtGain?.gain, dug * 0.16, 0.1)
    set(this.cutFilter?.frequency, 620 + dug * 700, 0.15)

    // ---------------------------------------------- agendadores
    const lookahead = t + 0.14

    // esteira: cada sapata bate no chão (passo de ~0,24 m)
    if (!wheeled && spd > 0.1) {
      const interval = 0.24 / Math.max(0.1, spd)
      if (this.nextClank < t) this.nextClank = t + Math.random() * 0.03
      let guard = 0
      while (this.nextClank < lookahead && guard++ < 8) {
        this.clank(this.nextClank, Math.min(0.11, 0.04 + spd * 0.022))
        this.nextClank += interval * (0.92 + Math.random() * 0.16)
      }
    } else if (this.nextClank < t) {
      this.nextClank = t + 0.2
    }

    // pneus: grãos de cascalho sendo esmagados (sem batida metálica)
    if (wheeled && spd > 0.3) {
      const interval = 0.3 / Math.max(0.3, spd)
      if (this.nextTread < t) this.nextTread = t + Math.random() * 0.05
      let guard = 0
      while (this.nextTread < lookahead && guard++ < 6) {
        this.grain(this.nextTread, 0.02 + spd * 0.006, 0.7)
        this.nextTread += interval * (0.6 + Math.random() * 0.8)
      }
    } else if (this.nextTread < t) {
      this.nextTread = t + 0.2
    }

    // terra sendo cortada: grãos contínuos, densidade pela força da escavação
    if (dug > 0.06) {
      const rate = 10 + dug * 34
      const interval = 1 / rate
      if (this.nextGrain < t) this.nextGrain = t
      let guard = 0
      while (this.nextGrain < lookahead && guard++ < 7) {
        this.grain(this.nextGrain, 0.03 + Math.random() * 0.04 * dug)
        this.nextGrain += interval * (0.4 + Math.random() * 1.2)
      }
    } else if (this.nextGrain < t) {
      this.nextGrain = t + 0.15
    }

    // pedras ocasionais raspando no metal
    if (dug > 0.25) {
      if (this.nextStone < t) this.nextStone = t + 0.2 + Math.random() * 0.8
      let guard = 0
      while (this.nextStone < lookahead && guard++ < 3) {
        this.stone(this.nextStone, 0.02 + Math.random() * 0.025)
        this.nextStone += 0.35 + Math.random() * 1.4
      }
    } else if (this.nextStone < t) {
      this.nextStone = t + 0.6
    }

    // alarme de ré da pá carregadeira
    if (wheeled && speed < -0.3) {
      if (this.nextBeep < t) this.nextBeep = t
      let guard = 0
      while (this.nextBeep < lookahead && guard++ < 3) {
        this.beep(this.nextBeep, 0.045)
        this.nextBeep += 0.78
      }
    } else if (this.nextBeep < t) {
      this.nextBeep = t + 0.4
    }

    // leve balanço da carroceria (a máquina de 20 t nunca fica parada)
    this.hullPhase += 0.016
  }

  /** bipe do alarme de ré */
  private beep(t: number, amp: number) {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master) return
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.value = 1180
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1180
    bp.Q.value = 2
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(amp, t + 0.01)
    g.gain.setValueAtTime(amp, t + 0.2)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26)
    osc.connect(bp).connect(g).connect(master)
    osc.start(t)
    osc.stop(t + 0.28)
  }
}

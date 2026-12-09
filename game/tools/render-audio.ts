/**
 * Renderiza o áudio do jogo FORA do jogo (OfflineAudioContext puro em JS) para
 * conferir o desenho do som sem depender de um aparelho.
 *
 *   npx tsx tools/render-audio.ts        -> tools/audio-preview.wav
 *
 * Roteiro (24 s):
 *   0  a  1,5  partida do motor
 *   1,5 a 5,5  ralenti e depois andando (esteira batendo no chão)
 *   5,5 a 10,5 cavando (hidráulica chiando + terra sendo cortada)
 *   10,5 a 13  despejo (terra caindo)
 *   13 a 17    pá carregadeira: pneus no cascalho + alarme de ré
 *   17 a 24    misto: giro com carga, chuva leve
 */
import { OfflineAudioContext } from 'web-audio-engine'
import { writeFileSync } from 'node:fs'
import { MachineAudio } from '../src/core/audio'

const SR = 48000
const DURATION = 24
const ctx: any = new OfflineAudioContext(1, SR * DURATION, SR)

// o áudio do jogo espera um navegador
;(globalThis as any).window = { AudioContext: function () { return ctx } }
try {
  Object.defineProperty(globalThis.navigator, 'audioSession', {
    value: { type: 'auto' },
    configurable: true,
  })
} catch {
  /* node já tem navigator, só falta o audioSession */
}

const audio = new MachineAudio()
// no render offline não há política de autoplay: nem resume nem gesto
;(audio as any).resumeIfNeeded = () => {}
;(audio as any).forceResume = () => {}
audio.start()

if (!audio.started) throw new Error('o sintetizador não iniciou')

type Pose = {
  rpm: number
  hydraulic: number
  digging: number
  load: number
  speed: number
  wheeled: boolean
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k))

function poseAt(t: number): Pose {
  // 0-1,5 partida, parada
  if (t < 1.5) return { rpm: 0.2, hydraulic: 0, digging: 0, load: 0, speed: 0, wheeled: false }
  // 1,5-5,5 acelera e anda
  if (t < 5.5) {
    const k = Math.min(1, (t - 1.5) / 1.6)
    return {
      rpm: lerp(0.2, 0.62, ease(k)),
      hydraulic: 0,
      digging: 0,
      load: 0,
      speed: lerp(0, 2.6, ease(k)),
      wheeled: false,
    }
  }
  // 5,5-10,5 cavando
  if (t < 10.5) {
    const k = (t - 5.5) / 5
    return {
      rpm: 0.55 + Math.sin(k * 9) * 0.1,
      hydraulic: 0.35 + Math.abs(Math.sin(k * 7)) * 0.5,
      digging: k < 0.72 ? 0.75 : 0.25,
      load: Math.min(1, k * 1.2),
      speed: 0,
      wheeled: false,
    }
  }
  // 10,5-13 despejo
  if (t < 13) {
    const k = (t - 10.5) / 2.5
    return { rpm: 0.6, hydraulic: k < 0.4 ? 0.7 : 0.15, digging: 0, load: 1 - k, speed: 0, wheeled: false }
  }
  // 13-17 pá carregadeira
  if (t < 17) {
    const k = (t - 13) / 4
    return {
      rpm: 0.5 + k * 0.3,
      hydraulic: 0.3 + Math.abs(Math.sin(k * 6)) * 0.4,
      digging: k > 0.5 && k < 0.75 ? 0.6 : 0,
      load: 0.4,
      speed: k > 0.45 ? -1.4 : 2.2,
      wheeled: true,
    }
  }
  // 17-24 misto com chuva
  const k = (t - 17) / 7
  return {
    rpm: 0.5 + Math.sin(k * 6) * 0.2,
    hydraulic: 0.25 + Math.abs(Math.sin(k * 11)) * 0.55,
    digging: k > 0.3 && k < 0.6 ? 0.65 : 0,
    load: 0.5,
    speed: Math.sin(k * 5) * 1.8,
    wheeled: false,
  }
}

// eventos de uma vez só
audio.crank(0.05)
const impacts = [10.8, 11.6, 12.4, 20.2]
const scrapes = [6.2, 7.4, 8.9, 18.4]

const dt = 1 / 60
for (let t = 0; t < DURATION; t += dt) {
  const p = poseAt(t)
  audio.update(p, t)
  audio.setRain(t > 17 ? 0.45 : 0)
  for (const i of impacts) if (i >= t && i < t + dt) audio.impact(0.85, i)
  for (const s of scrapes) if (s >= t && s < t + dt) audio.scrape(0.9, s)
  // hidráulica chegando no fim de curso
  if (Math.abs(t - 8.2) < dt) audio.clunk(0.8, t)
  if (Math.abs(t - 16.4) < dt) audio.clunk(0.6, t)
}

const rendered = await ctx.startRendering()
const ch: Float32Array = rendered.getChannelData(0)

// estatísticas
let peak = 0
let sum = 0
let clipped = 0
for (let i = 0; i < ch.length; i++) {
  const v = Math.abs(ch[i])
  if (v > peak) peak = v
  if (v > 0.999) clipped++
  sum += ch[i] * ch[i]
}
const rms = Math.sqrt(sum / ch.length)
console.log(`pico ${peak.toFixed(3)} | rms ${(20 * Math.log10(rms)).toFixed(1)} dBFS | clip ${clipped}`)
const partes: Array<[string, number, number]> = [
  ['partida 0-1,5', 0, 1.5],
  ['ralenti 1,5-3', 1.5, 3],
  ['andando 3-5,5', 3, 5.5],
  ['cavando 5,5-10,5', 5.5, 10.5],
  ['despejo 10,5-13', 10.5, 13],
  ['pneus 13-17', 13, 17],
  ['misto+chuva 17-24', 17, 24],
]
for (const [nome, a, b] of partes) {
  let acc = 0
  const i0 = Math.floor(a * SR)
  const i1 = Math.min(ch.length, Math.floor(b * SR))
  for (let i = i0; i < i1; i++) acc += ch[i] * ch[i]
  console.log(`  ${nome.padEnd(20)} ${(10 * Math.log10(acc / (i1 - i0) + 1e-12)).toFixed(1)} dB`)
}

// WAV 16 bits mono
const len = ch.length
const buf = Buffer.alloc(44 + len * 2)
buf.write('RIFF', 0)
buf.writeUInt32LE(36 + len * 2, 4)
buf.write('WAVE', 8)
buf.write('fmt ', 12)
buf.writeUInt32LE(16, 16)
buf.writeUInt16LE(1, 20)
buf.writeUInt16LE(1, 22)
buf.writeUInt32LE(SR, 24)
buf.writeUInt32LE(SR * 2, 28)
buf.writeUInt16LE(2, 32)
buf.writeUInt16LE(16, 34)
buf.write('data', 36)
buf.writeUInt32LE(len * 2, 40)
for (let i = 0; i < len; i++) {
  const v = Math.max(-1, Math.min(1, ch[i]))
  buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2)
}
writeFileSync(new URL('./audio-preview.wav', import.meta.url), buf)
console.log('gravado tools/audio-preview.wav')

// energia por faixa (para conferir se há grave de máquina, médio, agudo)
const bands: Array<[string, number, number]> = [
  ['sub 30-80', 30, 80],
  ['grave 80-250', 80, 250],
  ['médio 250-900', 250, 900],
  ['médio-alto 900-2500', 900, 2500],
  ['agudo 2500-8000', 2500, 8000],
]
for (const [name, lo, hi] of bands) {
  // energia por diferença de médias móveis (filtro de 1 polo)
  let prev = 0
  let acc = 0
  const a1 = Math.exp((-2 * Math.PI * hi) / SR)
  const a0 = Math.exp((-2 * Math.PI * lo) / SR)
  for (let i = 0; i < len; i++) {
    const lpHi = a1 * prev + (1 - a1) * ch[i]
    const lpLo = a0 * (prev === 0 ? ch[i] : lpHi) + (1 - a0) * lpHi
    prev = lpHi
    acc += (lpHi - lpLo) * (lpHi - lpLo)
  }
  console.log(`${name}: ${(10 * Math.log10(acc / len)).toFixed(1)} dB`)
}

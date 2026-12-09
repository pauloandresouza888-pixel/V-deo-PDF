import { readFileSync } from 'node:fs'
const b = readFileSync(new URL('./audio-preview.wav', import.meta.url))
const SR = b.readUInt32LE(24)
const n = (b.length - 44) / 2
const x = new Float32Array(n)
for (let i = 0; i < n; i++) x[i] = b.readInt16LE(44 + i * 2) / 32768
console.log('duração', (n / SR).toFixed(1), 's | canais mono | SR', SR)

// envelope de pico (janela 2 ms) no trecho do ralenti (1,5-3 s)
const i0 = Math.floor(1.9 * SR), i1 = Math.floor(3.0 * SR)
const win = Math.floor(SR * 0.002)
const env = []
for (let i = i0; i < i1; i += win) {
  let m = 0
  for (let k = i; k < Math.min(i + win, i1); k++) m = Math.max(m, Math.abs(x[k]))
  env.push(m)
}
const mean = env.reduce((a, b) => a + b, 0) / env.length
const pk = Math.max(...env)
console.log(`crest do envelope: ${(pk / mean).toFixed(2)} (diesel pulsado fica > 1,8; zumbido fica ~1,1)`)

// autocorrelação do envelope -> período dos pulsos
const e = env.map((v) => v - mean)
let melhor = 0, lag = 0
for (let L = Math.floor(0.006 * 500); L < Math.floor(0.06 * 500); L++) {
  let acc = 0
  for (let i = 0; i + L < e.length; i++) acc += e[i] * e[i + L]
  if (acc > melhor) { melhor = acc; lag = L }
}
console.log(`período dominante do pulso: ${(lag * 2).toFixed(1)} ms -> ${(1000 / (lag * 2)).toFixed(0)} Hz`)

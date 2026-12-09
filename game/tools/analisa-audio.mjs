import { readFileSync } from 'node:fs'
const b = readFileSync(new URL('./audio-preview.wav', import.meta.url))
const SR = b.readUInt32LE(24)
const n = (b.length - 44) / 2
const x = new Float32Array(n)
for (let i = 0; i < n; i++) x[i] = b.readInt16LE(44 + i * 2) / 32768

// envelope por segundo
const seg = SR
let linha = ''
for (let s = 0; s + seg <= n; s += seg) {
  let a = 0
  for (let i = s; i < s + seg; i++) a += x[i] * x[i]
  const db = 10 * Math.log10(a / seg + 1e-12)
  linha += `${Math.round(db)} `
}
console.log('RMS por segundo (dB):', linha)

// banda via biquad RBJ
function bp(freq, Q) {
  const w = (2 * Math.PI * freq) / SR
  const alpha = Math.sin(w) / (2 * Q)
  const a0 = 1 + alpha
  return { b0: alpha / a0, b2: -alpha / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - alpha) / a0 }
}
function energia(freq, Q = 1.4) {
  const c = bp(freq, Q)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, acc = 0
  for (let i = 0; i < n; i++) {
    const y = c.b0 * x[i] + c.b2 * x2 - c.a1 * y1 - c.a2 * y2
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y
    acc += y * y
  }
  return 10 * Math.log10(acc / n + 1e-12)
}
console.log('\nenergia por banda (dB):')
for (const [nome, f] of [['45 Hz (combustão)', 45], ['90 Hz (2ª)', 90], ['160 Hz (escape)', 160], ['520 Hz (terra/esteira)', 520], ['1400 Hz (hidráulica)', 1400], ['2200 Hz (metal)', 2200], ['3600 Hz (turbina/chiado)', 3600]]) {
  console.log(` ${nome.padEnd(22)} ${energia(f).toFixed(1)}`)
}

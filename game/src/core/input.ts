/**
 * Entrada híbrida: analógicos virtuais (toque) + botões + teclado.
 * O mesmo objeto alimenta a máquina, então teclado e toque são equivalentes.
 */

export type Vec2 = { x: number; y: number }

class VirtualStick {
  value: Vec2 = { x: 0, y: 0 }
  private pointerId: number | null = null
  private center = { x: 0, y: 0 }
  private radius = 60
  private knob: HTMLElement

  constructor(private el: HTMLElement) {
    this.knob = el.querySelector('.knob') as HTMLElement
    el.addEventListener('pointerdown', this.onDown)
    el.addEventListener('pointermove', this.onMove)
    el.addEventListener('pointerup', this.onUp)
    el.addEventListener('pointercancel', this.onUp)
  }

  private measure() {
    const r = this.el.getBoundingClientRect()
    this.center = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    this.radius = Math.min(r.width, r.height) * 0.38
  }

  private onDown = (e: PointerEvent) => {
    if (this.pointerId !== null) return
    this.pointerId = e.pointerId
    this.el.setPointerCapture(e.pointerId)
    this.measure()
    this.apply(e)
  }

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return
    this.apply(e)
  }

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return
    this.pointerId = null
    this.value.x = 0
    this.value.y = 0
    this.knob.style.transform = 'translate(-50%, -50%)'
  }

  private apply(e: PointerEvent) {
    let dx = e.clientX - this.center.x
    let dy = e.clientY - this.center.y
    const len = Math.hypot(dx, dy)
    if (len > this.radius) {
      dx = (dx / len) * this.radius
      dy = (dy / len) * this.radius
    }
    this.value.x = dx / this.radius
    this.value.y = -dy / this.radius
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
  }
}

class HoldButton {
  pressed = false
  private pointerId: number | null = null

  constructor(el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => {
      if (this.pointerId !== null) return
      this.pointerId = e.pointerId
      el.setPointerCapture(e.pointerId)
      this.pressed = true
      el.classList.add('active')
    })
    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerId) return
      this.pointerId = null
      this.pressed = false
      el.classList.remove('active')
    }
    el.addEventListener('pointerup', release)
    el.addEventListener('pointercancel', release)
    el.addEventListener('pointerleave', release)
  }
}

export class Input {
  private leftStick!: VirtualStick
  private rightStick!: VirtualStick

  private swingL!: HoldButton
  private swingR!: HoldButton
  private curlBtn!: HoldButton
  private dumpBtn!: HoldButton

  private keys = new Set<string>()
  onToggleCamera: (() => void) | null = null
  onCycleView: (() => void) | null = null
  onSwitchMachine: (() => void) | null = null
  onWinch: (() => void) | null = null
  onToggleSound: (() => void) | null = null
  onFirstGesture: (() => void) | null = null
  private gestureFired = false

  constructor(root: Document = document) {
    this.leftStick = new VirtualStick(root.querySelector('#stick-track') as HTMLElement)
    this.rightStick = new VirtualStick(root.querySelector('#stick-arm') as HTMLElement)
    this.swingL = new HoldButton(root.querySelector('#btn-swing-l') as HTMLElement)
    this.swingR = new HoldButton(root.querySelector('#btn-swing-r') as HTMLElement)
    this.curlBtn = new HoldButton(root.querySelector('#btn-curl') as HTMLElement)
    this.dumpBtn = new HoldButton(root.querySelector('#btn-dump') as HTMLElement)

    const camBtn = root.querySelector('#btn-cam') as HTMLElement
    camBtn.addEventListener('click', () => this.onToggleCamera?.())

    const viewBtn = root.querySelector('#btn-view') as HTMLElement
    viewBtn.addEventListener('click', () => this.onCycleView?.())

    const machineBtn = root.querySelector('#btn-machine') as HTMLElement | null
    machineBtn?.addEventListener('click', () => this.onSwitchMachine?.())

    const winchBtn = root.querySelector('#btn-winch') as HTMLElement | null
    winchBtn?.addEventListener('click', () => this.onWinch?.())

    const soundBtn = root.querySelector('#btn-sound') as HTMLElement
    soundBtn.addEventListener('click', () => {
      soundBtn.classList.toggle('muted')
      soundBtn.textContent = soundBtn.classList.contains('muted') ? 'Mudo' : 'Som'
      this.onToggleSound?.()
    })

    const gesture = () => {
      if (this.gestureFired) return
      this.gestureFired = true
      this.onFirstGesture?.()
    }
    addEventListener('pointerdown', gesture, { once: true })
    addEventListener('keydown', gesture, { once: true })

    addEventListener('keydown', (e) => {
      if (e.repeat) return
      this.keys.add(e.code)
      if (e.code === 'KeyC') this.onToggleCamera?.()
      if (e.code === 'KeyV') this.onCycleView?.()
      if (e.code === 'KeyM') this.onSwitchMachine?.()
      if (e.code === 'KeyG') this.onWinch?.()
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault()
      }
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => this.keys.clear())
  }

  /** -1..1 : x = esterçar, y = frente/ré */
  get track(): Vec2 {
    const k = this.keys
    let x = this.leftStick.value.x
    let y = this.leftStick.value.y
    if (k.has('KeyA')) x -= 1
    if (k.has('KeyD')) x += 1
    if (k.has('KeyW')) y += 1
    if (k.has('KeyS')) y -= 1
    return { x: clamp(x), y: clamp(y) }
  }

  /** x = lança (stick), y = braço (boom) */
  get arm(): Vec2 {
    const k = this.keys
    let x = this.rightStick.value.x
    let y = this.rightStick.value.y
    if (k.has('ArrowLeft')) x -= 1
    if (k.has('ArrowRight')) x += 1
    if (k.has('ArrowUp')) y += 1
    if (k.has('ArrowDown')) y -= 1
    return { x: clamp(x), y: clamp(y) }
  }

  get swing(): number {
    const k = this.keys
    let v = 0
    if (this.swingL.pressed || k.has('KeyQ')) v -= 1
    if (this.swingR.pressed || k.has('KeyE')) v += 1
    return clamp(v)
  }

  get bucketCmd(): number {
    // +1 fecha a caçamba (cava), -1 abre (despeja)
    const k = this.keys
    let v = 0
    if (this.curlBtn.pressed || k.has('Space')) v += 1
    if (this.dumpBtn.pressed || k.has('ShiftLeft')) v -= 1
    return clamp(v)
  }
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v))

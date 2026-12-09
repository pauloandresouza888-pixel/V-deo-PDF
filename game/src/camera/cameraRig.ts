import * as THREE from 'three'

/** qualquer máquina que a câmera consiga seguir */
export type MachineView = {
  yaw: number
  swing: number
  position: THREE.Vector3
  cabWorld: THREE.Vector3
}

export type CameraMode = 'chase' | 'cab'

type Preset = { distance: number; lift: number; target: number; label: string }

const PRESETS: Preset[] = [
  { distance: 10.5, lift: 1.6, target: 2.2, label: 'perto' },
  { distance: 17, lift: 2.8, target: 2.9, label: 'médio' },
  { distance: 27, lift: 4.6, target: 3.4, label: 'longe' },
]

/**
 * Câmera alternável (3ª pessoa ↔ cabine) com **três presets** de enquadramento.
 * Em retrato, o preset encolhe para a máquina não virar um pontinho.
 */
export class CameraRig {
  mode: CameraMode = 'chase'
  preset = 1
  yawOffset = 0
  lookPitch = 0.22
  zoom = 1

  private target = new THREE.Vector3()
  private desired = new THREE.Vector3()
  private snap = false

  constructor(
    private camera: THREE.PerspectiveCamera,
    private machine: MachineView,
  ) {}

  /** troca de máquina sem atravessar o mapa com a câmera */
  setMachine(m: MachineView) {
    this.machine = m
    this.snap = true
  }

  toggle() {
    this.mode = this.mode === 'chase' ? 'cab' : 'chase'
    this.camera.near = this.mode === 'cab' ? 0.12 : 0.5
    this.camera.updateProjectionMatrix()
    this.yawOffset = 0
    this.lookPitch = this.mode === 'cab' ? 0.06 : 0.22
  }

  cycleView() {
    this.preset = (this.preset + 1) % PRESETS.length
    return PRESETS[this.preset].label
  }

  get viewLabel() {
    return PRESETS[this.preset].label
  }

  drag(dx: number, dy: number) {
    this.yawOffset -= dx * 0.006
    this.lookPitch = THREE.MathUtils.clamp(this.lookPitch + dy * 0.004, -0.35, 1.1)
  }

  zoomBy(delta: number) {
    this.zoom = THREE.MathUtils.clamp(this.zoom + delta * 0.0015, 0.7, 1.7)
  }

  update(dt: number) {
    const m = this.machine
    const smooth = this.snap ? 1 : 1 - Math.exp(-9 * dt)
    this.snap = false

    if (this.mode === 'chase') {
      const p = PRESETS[this.preset]
      const narrow = this.camera.aspect < 1
      const dist = p.distance * this.zoom * (narrow ? 0.68 : 1)
      const lift = p.lift * (narrow ? 0.8 : 1)

      const a = m.yaw + this.yawOffset
      const pitch = THREE.MathUtils.clamp(this.lookPitch, 0.05, 1.0)
      const horiz = dist * Math.cos(pitch)
      this.desired.set(
        m.position.x - Math.sin(a) * horiz,
        m.position.y + lift + dist * Math.sin(pitch),
        m.position.z - Math.cos(a) * horiz,
      )
      this.camera.position.lerp(this.desired, smooth)
      this.target.set(m.position.x, m.position.y + p.target, m.position.z)
      this.camera.lookAt(this.target)
    } else {
      const a = m.yaw + m.swing + this.yawOffset
      const cab = m.cabWorld
      this.camera.position.set(cab.x + Math.sin(a) * 0.28, cab.y + 0.38, cab.z + Math.cos(a) * 0.28)
      this.camera.rotation.order = 'YXZ'
      this.camera.rotation.set(-0.1 + this.lookPitch * 0.5, a + Math.PI, 0)
    }
  }
}

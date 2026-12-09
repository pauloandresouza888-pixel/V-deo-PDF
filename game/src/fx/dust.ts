import * as THREE from 'three'

/**
 * Poeira: nuvens de partículas macias (Points com shader próprio).
 * Barata: 1 draw call, sem textura, tamanho e alfa por partícula.
 */

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  uniform float uPixelRatio;
  void main() {
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * 320.0 / max(1.0, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`

const FRAG = /* glsl */ `
  varying float vAlpha;
  uniform vec3 uColor;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    float a = smoothstep(0.5, 0.02, d) * vAlpha;
    if (a <= 0.003) discard;
    gl_FragColor = vec4(uColor, a);
  }
`

export class Dust {
  points: THREE.Points
  private pos: Float32Array
  private vel: Float32Array
  private size: Float32Array
  private alpha: Float32Array
  private life: Float32Array
  private maxLife: Float32Array
  private cursor = 0
  private capacity: number
  private geo: THREE.BufferGeometry

  constructor(capacity = 120) {
    this.capacity = capacity
    this.pos = new Float32Array(capacity * 3)
    this.vel = new Float32Array(capacity * 3)
    this.size = new Float32Array(capacity)
    this.alpha = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.maxLife = new Float32Array(capacity)

    this.geo = new THREE.BufferGeometry()
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1))
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1))
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uColor: { value: new THREE.Color('#c9b48c') },
        uPixelRatio: { value: Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) },
      },
      transparent: true,
      depthWrite: false,
    })

    this.points = new THREE.Points(this.geo, mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 3
  }

  spawn(x: number, y: number, z: number, count = 3, power = 1) {
    for (let k = 0; k < count; k++) {
      const i = this.cursor
      this.cursor = (this.cursor + 1) % this.capacity

      this.pos[i * 3] = x + (Math.random() - 0.5) * 0.7 * power
      this.pos[i * 3 + 1] = y + Math.random() * 0.3
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.7 * power

      this.vel[i * 3] = (Math.random() - 0.5) * 1.1 * power
      this.vel[i * 3 + 1] = 0.35 + Math.random() * 0.7 * power
      this.vel[i * 3 + 2] = (Math.random() - 0.5) * 1.1 * power

      const life = 0.9 + Math.random() * 1.1
      this.life[i] = life
      this.maxLife[i] = life
      this.size[i] = 0.5 + Math.random() * 0.7
      this.alpha[i] = 0.35 + Math.random() * 0.25
    }
  }

  update(dt: number) {
    let any = false
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue
      any = true
      this.life[i] -= dt

      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      this.vel[i * 3] *= 1 - 1.4 * dt
      this.vel[i * 3 + 2] *= 1 - 1.4 * dt
      this.vel[i * 3 + 1] *= 1 - 0.7 * dt

      const t = Math.max(0, this.life[i] / this.maxLife[i])
      this.alpha[i] = t * t * 0.5
      this.size[i] += dt * 1.4

      if (this.life[i] <= 0) this.alpha[i] = 0
    }
    if (any) {
      this.geo.attributes.position.needsUpdate = true
      this.geo.attributes.aSize.needsUpdate = true
      this.geo.attributes.aAlpha.needsUpdate = true
    }
  }
}

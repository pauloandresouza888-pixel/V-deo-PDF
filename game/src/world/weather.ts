import * as THREE from 'three'

/**
 * Ciclo de dia/noite + chuva.
 *
 * - 1 dia completo = 15 min (900 s).
 * - Sol desce/lê a lua; céu, névoa e luzes acompanham.
 * - Chuva chega e passa sozinha; molha o solo, que perde aderência
 *   (`terrain.wetness`) e faz a máquina atolar muito mais fácil.
 */

const DAY_LEN = 900

const C = {
  dayTop: new THREE.Color('#6f9fc9'),
  dayMid: new THREE.Color('#b9d4e8'),
  dayBot: new THREE.Color('#ebdfc6'),
  duskTop: new THREE.Color('#5b6f92'),
  duskMid: new THREE.Color('#c98a5e'),
  duskBot: new THREE.Color('#e8b47a'),
  nightTop: new THREE.Color('#060a14'),
  nightMid: new THREE.Color('#131f31'),
  nightBot: new THREE.Color('#243247'),
}

export type WeatherTargets = {
  skyUniforms: { [k: string]: { value: THREE.Color } }
  sun: THREE.DirectionalLight
  moon: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
  fog: THREE.Fog
  scene: THREE.Scene
}

export class Weather {
  /** 0 = meia-noite, 0.25 = amanhecer, 0.5 = meio-dia, 0.75 = anoitecer */
  time = 0.36

  rainIntensity = 0
  private targetRain = 0
  private nextRainChange = 45 + Math.random() * 60

  /** 0 seco … 1 encharcado (usado pela física) */
  wetness = 0

  rain: THREE.LineSegments
  private drops: Float32Array
  private dropCount: number
  private rainMat: THREE.LineBasicMaterial

  sunDir = new THREE.Vector3(0.5, 0.85, 0.35).normalize()

  private top = new THREE.Color()
  private mid = new THREE.Color()
  private bot = new THREE.Color()
  private tmp = new THREE.Color()

  constructor(
    private t: WeatherTargets,
    drops = 700,
  ) {
    this.dropCount = drops
    this.drops = new Float32Array(drops * 6)
    for (let i = 0; i < drops; i++) {
      this.resetDrop(i, 0)
    }
    // as gotas nascem em volta da origem; o update reposiciona perto da máquina
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.drops, 3))
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#cfe0ee',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    this.rain = new THREE.LineSegments(geo, this.rainMat)
    this.rain.frustumCulled = false
    this.rain.visible = false
    t.scene.add(this.rain)
  }

  get isNight() {
    return this.daylight < 0.35
  }

  get raining() {
    return this.rainIntensity > 0.04
  }

  private resetDrop(i: number, centerY: number) {
    const x = (Math.random() - 0.5) * 46
    const y = centerY + 12 + Math.random() * 12
    const z = (Math.random() - 0.5) * 46
    const len = 0.55 + Math.random() * 0.7
    this.drops[i * 6 + 0] = x
    this.drops[i * 6 + 1] = y
    this.drops[i * 6 + 2] = z
    this.drops[i * 6 + 3] = x + 0.05
    this.drops[i * 6 + 4] = y - len
    this.drops[i * 6 + 5] = z
  }

  private daylight = 1

  /** elevação do sol, -1 (meia-noite) … 1 (meio-dia) */
  private elevation() {
    return -Math.cos(this.time * Math.PI * 2)
  }

  update(dt: number, center: THREE.Vector3) {
    this.time = (this.time + dt / DAY_LEN) % 1
    const elev = this.elevation()

    const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.3)
    this.daylight = day
    const sunset = Math.exp(-Math.pow((elev - 0.06) / 0.16, 2)) * (1 - Math.max(0, -elev) * 0.4)

    // ---- céu
    this.top.copy(C.nightTop).lerp(C.dayTop, day)
    this.mid.copy(C.nightMid).lerp(C.dayMid, day)
    this.bot.copy(C.nightBot).lerp(C.dayBot, day)
    const warm = Math.max(0, Math.min(1, sunset)) * 0.75
    this.top.lerp(C.duskTop, warm)
    this.mid.lerp(C.duskMid, warm)
    this.bot.lerp(C.duskBot, warm)

    const su = this.t.skyUniforms
    su.top.value.copy(this.top)
    su.mid.value.copy(this.mid)
    su.bottom.value.copy(this.bot)

    // ---- luzes
    this.t.sun.intensity = 2.2 * day
    this.t.sun.color.setRGB(1, 0.94, 0.86).lerp(this.tmp.setRGB(1, 0.63, 0.42), Math.min(1, sunset * 0.8))
    this.t.sun.visible = day > 0.02
    this.t.moon.intensity = 0.45 * (1 - day)
    this.t.hemi.intensity = 0.16 + 1.0 * day
    this.t.hemi.color.copy(this.mid).lerp(new THREE.Color('#ffffff'), 0.35)
    this.t.hemi.groundColor.setRGB(0.42, 0.36, 0.25).multiplyScalar(0.35 + 0.65 * day)
    this.t.fog.color.copy(this.mid)

    // ---- posição do sol (a cena recebe a direção)
    const az = this.time * Math.PI * 2
    this.sunDir.set(Math.cos(az) * 0.75, Math.max(0.12, elev), Math.sin(az) * 0.35).normalize()

    // ---- chuva
    this.nextRainChange -= dt
    if (this.nextRainChange <= 0) {
      this.nextRainChange = 100 + Math.random() * 160
      this.targetRain = this.targetRain > 0 ? 0 : 0.5 + Math.random() * 0.5
    }
    const speedIn = 1 / 14
    const speedOut = 1 / 22
    const delta = this.targetRain - this.rainIntensity
    this.rainIntensity +=
      delta > 0
        ? Math.min(delta, speedIn * this.targetRain * dt + 0.002 * dt)
        : Math.max(delta, speedOut * dt)
    this.rainIntensity = THREE.MathUtils.clamp(this.rainIntensity, 0, 1)

    // solo encharca devagar e seca mais devagar ainda
    if (this.rainIntensity > 0.05) this.wetness += (this.rainIntensity * dt) / 38
    else this.wetness -= dt / 130
    this.wetness = THREE.MathUtils.clamp(this.wetness, 0, 1)

    // ---- partículas de chuva
    const visible = this.rainIntensity > 0.03
    this.rain.visible = visible
    if (visible) {
      this.rainMat.opacity = 0.18 + this.rainIntensity * 0.32
      const arr = this.drops
      const fall = 22 * dt
      const driftX = 1.6 * dt
      const activeDrops = Math.floor(this.dropCount * Math.min(1, this.rainIntensity * 1.15))
      for (let i = 0; i < this.dropCount; i++) {
        if (i >= activeDrops) {
          // encolhe a gota para não aparecer
          arr[i * 6 + 4] = arr[i * 6 + 1]
          continue
        }
        arr[i * 6 + 1] -= fall
        arr[i * 6 + 4] -= fall
        arr[i * 6 + 0] += driftX
        arr[i * 6 + 3] += driftX
        const farX = Math.abs(arr[i * 6] - center.x) > 26
        const farZ = Math.abs(arr[i * 6 + 2] - center.z) > 26
        if (arr[i * 6 + 1] < center.y - 8 || farX || farZ) {
          const x = center.x + (Math.random() - 0.5) * 46
          const z = center.z + (Math.random() - 0.5) * 46
          const y = center.y + 14 + Math.random() * 12
          const len = 0.55 + Math.random() * 0.7
          arr[i * 6 + 0] = x
          arr[i * 6 + 1] = y
          arr[i * 6 + 2] = z
          arr[i * 6 + 3] = x + 0.05
          arr[i * 6 + 4] = y - len
          arr[i * 6 + 5] = z
        }
      }
      ;(this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
    }
  }
}

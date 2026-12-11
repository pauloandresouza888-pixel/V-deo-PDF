import * as THREE from 'three'

/**
 * Fumaça do escapamento.
 *
 * São sprites (quadrados sempre de frente para a câmera) com um círculo macio
 * desenhado em canvas — sem textura de arquivo, sem transparência pesada. Cada
 * baforada nasce na boca do cano, sobe, cresce e se dissolve. O quanto sai
 * depende do giro do motor: parado quase não fuma, escavando sai fumaça cheia.
 *
 * O grupo fica preso na casa (girar a máquina leva a fumaça junto), mas as
 * baforadas se movem no mundo — por isso o grupo é atualizado com a matriz da
 * casa já aplicada apenas na posição de nascimento.
 */
export class Escapamento {
  readonly group = new THREE.Group()
  private puffs: {
    sp: THREE.Sprite
    t: number
    vida: number
    vel: THREE.Vector3
  }[] = []
  private acc = 0
  private vento = new THREE.Vector3(0.06, 0, 0.04)

  constructor(max = 16) {
    const tex = softCircle()
    for (let i = 0; i < max; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: 0x26262a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      const sp = new THREE.Sprite(mat)
      sp.visible = false
      sp.scale.setScalar(0.12)
      this.group.add(sp)
      this.puffs.push({ sp, t: 0, vida: 0, vel: new THREE.Vector3() })
    }
  }

  /** `rpm` de 0 a 1 (parado → 0,16; escavando chega perto de 1) */
  update(dt: number, rpm: number) {
    const passo = Math.min(dt, 0.1)
    // baforada a cada ~1,1 s em marcha lenta e a cada ~0,2 s sob carga
    this.acc += passo * (0.9 + rpm * 4)
    while (this.acc >= 1) {
      this.acc -= 1
      this.solta(rpm)
    }
    for (const p of this.puffs) {
      if (!p.sp.visible) continue
      p.t += passo
      const k = p.t / p.vida
      if (k >= 1) {
        p.sp.visible = false
        p.sp.material.opacity = 0
        continue
      }
      p.sp.position.addScaledVector(p.vel, passo)
      p.vel.y *= 1 - passo * 0.5
      p.vel.addScaledVector(this.vento, passo)
      const escala = 0.16 + 0.62 * k
      p.sp.scale.setScalar(escala)
      // entra rápido, sai devagar: fumaça densa na boca do cano
      const nascendo = Math.min(1, p.t / 0.18)
      p.sp.material.opacity = 0.42 * nascendo * (1 - k) ** 1.6
    }
  }

  private solta(rpm: number) {
    const p = this.puffs.find((q) => !q.sp.visible)
    if (!p) return
    p.t = 0
    p.vida = 1.5 + Math.random() * 0.8
    p.vel.set(
      (Math.random() - 0.5) * 0.12,
      0.55 + rpm * 0.35 + Math.random() * 0.15,
      (Math.random() - 0.5) * 0.12,
    )
    p.sp.position.set(
      (Math.random() - 0.5) * 0.04,
      0,
      (Math.random() - 0.5) * 0.04,
    )
    p.sp.scale.setScalar(0.16)
    p.sp.material.opacity = 0
    p.sp.visible = true
  }
}

/** círculo branco com borda esfumada, desenhado uma vez em canvas */
function softCircle(): THREE.Texture {
  const n = 64
  const c = document.createElement('canvas')
  c.width = n
  c.height = n
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2)
    grad.addColorStop(0, 'rgba(255,255,255,0.95)')
    grad.addColorStop(0.45, 'rgba(255,255,255,0.5)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, n, n)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

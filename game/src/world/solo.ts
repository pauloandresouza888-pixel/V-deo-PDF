import * as THREE from 'three'

/**
 * Tipos de solo e umidade do terreno.
 *
 * Antes existia um único "grau de molhado" no mapa inteiro (`terrain.wetness`):
 * servia para a máquina atolar e para a poeira sumir, mas toda a terra do mundo
 * era a mesma terra. Aqui o mapa ganha **dois campos por célula**:
 *
 *  - `tipo`: seco, úmido, barro, areia ou cascalho;
 *  - `umidade`: 0 = torrado, 1 = encharcado.
 *
 * O tipo é sorteado uma vez (determinístico: mesmo mundo, mesmo mapa) a partir
 * da altura e da declividade — areia perto da água, cascalho no alto e nas
 * encostas, barro nas baixadas, e o resto seco com manchas de úmido.
 *
 * A umidade vem da chuva com **histerese**: molha em minutos, seca em dezenas
 * de minutos, e cada tipo tem a sua velocidade (areia seca rápido, barro quase
 * não seca). As células são atualizadas em rodadas — uma faixa por quadro —,
 * então o custo é fixo e baixo mesmo com o mapa todo.
 *
 * Quem usa: `granular.ts` (tamanho, atrito, quique e cor de cada torrão) e o
 * resto do jogo pelo `terrain.wetness` global, que continua valendo para a
 * tração das máquinas.
 */

export const enum SoloTipo {
  Seco = 0,
  Umido = 1,
  Barro = 2,
  Areia = 3,
  Cascalho = 4,
}

export type SoloDef = {
  nome: string
  /** atrito interno do torrão (1 = referência) */
  mu: number
  /** quique no chão (baixo = terra não pula) */
  restituicao: number
  /** tamanho do torrão em relação ao padrão */
  escala: number
  /** massa específica seca (kg/m³) */
  densidade: number
  /** 0 solto .. 1 grudento — pesa no atrito e na aderência à caçamba */
  coesao: number
  /** multiplicador de poeira levantada */
  poeira: number
  /** quanto molha (1 = rápido) e quanto demora a secar (1 = rápido) */
  molhaRapido: number
  secaRapido: number
  /** tons dos torrões */
  paleta: number[]
}

export const SOLOS: SoloDef[] = [
  {
    nome: 'terra seca',
    mu: 1.02,
    restituicao: 0.1,
    escala: 1,
    densidade: 1600,
    coesao: 0.18,
    poeira: 1,
    molhaRapido: 1,
    secaRapido: 1,
    paleta: [0x7d4a32, 0x86513a, 0x8a563c, 0x94603f],
  },
  {
    nome: 'terra úmida',
    mu: 1.32,
    restituicao: 0.05,
    escala: 1.08,
    densidade: 1680,
    coesao: 0.46,
    poeira: 0.35,
    molhaRapido: 0.8,
    secaRapido: 0.55,
    paleta: [0x6b3f2b, 0x754734, 0x5e3726],
  },
  {
    nome: 'barro',
    mu: 1.72,
    restituicao: 0.02,
    escala: 1.18,
    densidade: 1780,
    coesao: 0.82,
    poeira: 0.05,
    molhaRapido: 0.5,
    secaRapido: 0.22,
    paleta: [0x4e3226, 0x563829, 0x452c21],
  },
  {
    nome: 'areia',
    mu: 0.74,
    restituicao: 0.16,
    escala: 0.8,
    densidade: 1520,
    coesao: 0.08,
    poeira: 0.55,
    molhaRapido: 1.6,
    secaRapido: 1.7,
    paleta: [0xc9a878, 0xd3b489, 0xb99a6e],
  },
  {
    nome: 'cascalho',
    mu: 0.9,
    restituicao: 0.34,
    escala: 1.14,
    densidade: 1900,
    coesao: 0.1,
    poeira: 0.3,
    molhaRapido: 1.2,
    secaRapido: 1.4,
    paleta: [0x8b8378, 0x9a9287, 0x7b7268],
  },
]

// tabelas por tipo: evitam procura de objeto e multiplicação no laço quente
const F_ALVO = SOLOS.map((d) => 0.75 + 0.5 * d.coesao)
const F_MOLHA = SOLOS.map((d) => 0.022 * d.molhaRapido)
const F_SECA = SOLOS.map((d) => 0.0016 * d.secaRapido)

/** hash determinístico por célula (mesmo mundo → mesmo solo) */
function sorteio(i: number, j: number): number {
  const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453
  return h - Math.floor(h)
}

export class SoloField {
  readonly n: number
  readonly tipo: Uint8Array
  readonly umidade: Float32Array
  private cursor = 0
  private readonly size: number
  private readonly cellSize: number
  /** rodadas por quadro: cada célula é reavaliada a cada ~24 quadros (~0,4 s) */
  private readonly faixas = 24
  private readonly total: number

  constructor(
    n: number,
    size: number,
    cellSize: number,
    private readonly altura: (x: number, z: number) => number,
    private readonly waterLevel: number,
  ) {
    this.n = n
    this.size = size
    this.cellSize = cellSize
    this.total = n * n
    this.tipo = new Uint8Array(this.total)
    this.umidade = new Float32Array(this.total)
    this.semear(size, cellSize)
  }

  /** distribui os tipos pelo mapa (uma vez) */
  private semear(size: number, cellSize: number) {
    const n = this.n
    const meio = size * 0.5
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = i * cellSize - meio
        const z = j * cellSize - meio
        const h = this.altura(x, z)
        const s = sorteio(i, j)
        // declividade local (amostra barata em cruz)
        const d = cellSize
        const decl = Math.hypot(
          this.altura(x + d, z) - this.altura(x - d, z),
          this.altura(x, z + d) - this.altura(x, z - d),
        ) / (2 * d)
        const pertoDagua = h < this.waterLevel + 3.2
        let t: SoloTipo = SoloTipo.Seco
        if (pertoDagua) t = s < 0.62 ? SoloTipo.Areia : SoloTipo.Umido
        else if (decl > 0.34 || h > this.waterLevel + 26) t = s < 0.55 ? SoloTipo.Cascalho : SoloTipo.Seco
        else if (h < this.waterLevel + 9 && s < 0.42) t = SoloTipo.Barro
        else if (s < 0.16) t = SoloTipo.Umido
        this.tipo[j * n + i] = t
      }
    }
  }

  private idx(x: number, z: number): number {
    const n = this.n
    const meio = this.size * 0.5
    const i = THREE.MathUtils.clamp(Math.round((x + meio) / this.cellSize), 0, n - 1)
    const j = THREE.MathUtils.clamp(Math.round((z + meio) / this.cellSize), 0, n - 1)
    return j * n + i
  }

  tipoAt(x: number, z: number): number {
    return this.tipo[this.idx(x, z)]
  }

  umidadeAt(x: number, z: number): number {
    return this.umidade[this.idx(x, z)]
  }

  /** def do tipo na posição (com o tamanho/atrito/cores já resolvidos) */
  defAt(x: number, z: number): { def: SoloDef; umidade: number } {
    const k = this.idx(x, z)
    return { def: SOLOS[this.tipo[k]] ?? SOLOS[0], umidade: this.umidade[k] }
  }

  /**
   * Avança a umidade uma faixa do mapa por quadro.
   * `chuva` 0..1 (intensidade atual), `molhado` 0..1 (o global que já existia).
   */
  molhar(dt: number, chuva: number, molhado: number) {
    const n = this.n
    const linhas = Math.max(1, Math.ceil(n / this.faixas))
    // cada célula é visitada uma vez a cada `faixas` quadros: o passo de tempo
    // dela é o tempo que passou desde a última visita
    const passo = Math.min(dt, 0.1) * this.faixas
    for (let r = 0; r < linhas; r++) {
      const j = this.cursor % n
      this.cursor++
      const base = j * n
      const chuvaF = 0.35 + chuva
      for (let i = 0; i < n; i++) {
        const k = base + i
        const t = this.tipo[k]
        // alvo: o global da chuva, modulado pela coesão — barro encharca mais,
        // areia e cascalho seguram menos água no torrão
        let alvo = molhado * F_ALVO[t]
        if (alvo > 1) alvo = 1
        const atual = this.umidade[k]
        if (atual === alvo) continue
        if (alvo > atual) {
          // molha em ~30 s de chuva cheia
          const passoCell = F_MOLHA[t] * chuvaF * passo
          const novo = atual + passoCell
          this.umidade[k] = novo > alvo ? alvo : novo
        } else {
          // seca em muitos minutos (não volta a ficar seco de um quadro pro outro)
          const novo = atual - F_SECA[t] * passo
          this.umidade[k] = novo < alvo ? alvo : novo
        }
      }
    }
  }

  /** cor do torrão: tom do tipo, escurecido e mais saturado quando molhado */
  cor(x: number, z: number, out: THREE.Color): number {
    const k = this.idx(x, z)
    const def = SOLOS[this.tipo[k]] ?? SOLOS[0]
    const pal = def.paleta
    out.setHex(pal[(Math.random() * pal.length) | 0])
    const u = this.umidade[k]
    out.offsetHSL(0, 0.03 * u, -0.05 - 0.13 * u)
    out.offsetHSL(0, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.03)
    return this.tipo[k]
  }

  /** fração do mapa molhada (diagnóstico/HUD) */
  get fracaoMolhada(): number {
    let conta = 0
    for (let k = 0; k < this.total; k++) if (this.umidade[k] > 0.45) conta++
    return conta / this.total
  }

  /** quantas células de cada tipo (diagnóstico) */
  contagem(): number[] {
    const c = [0, 0, 0, 0, 0]
    for (let k = 0; k < this.total; k++) c[this.tipo[k]]++
    return c
  }
}

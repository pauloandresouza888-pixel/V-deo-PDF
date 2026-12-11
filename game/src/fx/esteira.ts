/**
 * Esteira/roda contra o solo: tração, afundamento e patinação.
 *
 * Não é decoração: é o número que decide se a máquina anda, derrapa ou atola,
 * e quanto ela afunda — e o afundamento é o que escreve o rastro no chunk
 * volumétrico depois (o rastro é geometria, não textura).
 *
 * Pressão de contato = peso ÷ área de apoio da sapata. Cada solo aguenta uma
 * pressão antes de ceder (capacidade de suporte); acima dela a sapata afunda,
 * e quanto mais afunda, mais atrito de arrasto aparece — por isso atolar
 * "agarra" em vez de só deslizar.
 */
export type SoloParaEsteira = {
  mu: number
  coesao: number
}

/** capacidade de suporte típica de cada solo (kPa), por coesão */
function suporteKPa(coesao: number): number {
  // barro coeso aguenta muito mais que areia solta
  return 45 + coesao * 320
}

export type ResultadoEsteira = {
  /** atrito efetivo entre sapata e solo */
  mu: number
  /** força de tração disponível (N) */
  tracaoN: number
  /** quanto a sapata afunda (m) — vira rastro */
  afundamentoM: number
  /** 0 = agarra 100%, 1 = patina 100% */
  patinacao: number
}

/**
 * @param def       solo do lugar (mu, coesao)
 * @param umidade   0..1 da célula
 * @param cargaKg   peso sobre o apoio
 * @param areaM2    área de contato das sapatas (m²)
 * @param demandaN  força que a máquina quer aplicar (N)
 */
export function esteiraNoSolo(
  def: SoloParaEsteira,
  umidade: number,
  cargaKg: number,
  areaM2: number,
  demandaN: number,
): ResultadoEsteira {
  const g = 9.81
  // molhado: menos atrito e muito menos suporte
  const mu = def.mu * (1 - 0.35 * umidade)
  const pressaoKPa = (cargaKg * g) / areaM2 / 1000
  const capacidade = suporteKPa(def.coesao) * (1 - 0.6 * umidade)
  const razao = pressaoKPa / capacidade
  // afundamento satura em 0,35 m (meia roda) — a máquina atola, não some
  const afundamentoM = Math.max(0, Math.min(0.35, (razao - 1) * 0.16 + razao * 0.03))
  // sapata afundada tem mais parede de terra à frente: segura mais
  const muEfetivo = mu * (1 + 1.2 * afundamentoM)
  const tracaoN = muEfetivo * cargaKg * g
  const patinacao = demandaN <= 1 ? 0 : Math.max(0, Math.min(1, 1 - tracaoN / demandaN))
  return { mu: muEfetivo, tracaoN, afundamentoM, patinacao }
}

import type { Terrain } from '../world/terrain'

/**
 * Adaptador para a locomoção: amostra o solo onde a máquina está e devolve
 * quanta tração ela tem, comparada ao melhor caso do canteiro. É isto que as
 * máquinas vão consumir no lugar do `wetness` global — hoje elas usam o mesmo
 * grip em qualquer lugar, mesmo em cima de areia molhada.
 *
 * Devolve 0..1: 1 = barro seco (agarra tudo), 0 = areia encharcada.
 */
export function aderenciaNoLugar(
  terrain: Terrain,
  x: number,
  z: number,
  cargaKg: number,
  areaM2: number,
  demandaN: number,
): { aderencia: number; afundamentoM: number; patinacao: number } {
  const { def, umidade } = terrain.solo.defAt(x, z)
  const r = esteiraNoSolo({ mu: def.mu, coesao: def.coesao }, umidade, cargaKg, areaM2, demandaN)
  // referência: barro seco com o mesmo peso/área (o melhor que existe aqui)
  const melhor = esteiraNoSolo({ mu: 1.72, coesao: 0.42 }, 0, cargaKg, areaM2, demandaN)
  const aderencia = Math.max(0, Math.min(1, r.tracaoN / Math.max(1, melhor.tracaoN)))
  return { aderencia, afundamentoM: r.afundamentoM, patinacao: r.patinacao }
}

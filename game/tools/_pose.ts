import * as THREE from 'three'
import { Terrain } from '../src/world/terrain'
import { Excavator } from '../src/machines/excavator'
import { Loader } from '../src/machines/loader'

const t = new Terrain({ size: 120, segments: 60, waterLevel: -50 })
t.flattenArea(0, 0, 40, 3)
for (const M of [Excavator, Loader]) {
  const m: any = new M(t, { x: 0, z: 0 })
  m.root.updateMatrixWorld(true)
  const axis = (v: THREE.Vector3) => {
    const mw = m.bucketPivot.matrixWorld.clone()
    const o = new THREE.Vector3().setFromMatrixPosition(mw)
    const p = v.clone().applyMatrix4(mw)
    return p.sub(o).normalize()
  }
  const fwd = axis(new THREE.Vector3(0, 0, 1))
  const up = axis(new THREE.Vector3(0, 1, 0))
  console.log(M.name, 'baixo/caçamba: frente local +z ->', fwd.toArray().map((n: number) => n.toFixed(2)).join(','))
  console.log('     up local +y ->', up.toArray().map((n: number) => n.toFixed(2)).join(','))
  console.log('     boom', m.boom.toFixed(2), 'stick', (m.stick ?? 0).toFixed(2), 'bucket/curl', (m.bucket ?? m.curl).toFixed(2))
  const tip = m.tipWorld
  console.log('     ponta', tip.toArray().map((n: number) => n.toFixed(2)).join(','), 'altura s/ solo', (tip.y - t.heightAt(tip.x, tip.z)).toFixed(2))
}

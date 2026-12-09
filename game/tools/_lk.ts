import * as THREE from 'three'
import { Terrain } from '../src/world/terrain'
import { Excavator } from '../src/machines/excavator'
const t = new Terrain({ size: 120, segments: 64, waterLevel: -50 })
t.flattenArea(0, 0, 40, 0)
const ex: any = new Excavator(t, { x: 0, z: 0 })
const idle = { track: { x: 0, y: 0 }, arm: { x: 0, y: 0 }, swing: 0, bucketCmd: 0 }
for (let a = -0.6; a <= 1.4; a += 0.35) {
  ex.bucket = a
  ex.bucketPivot.rotation.x = -a
  ex.solveLinkage()
  ex.root.updateMatrixWorld(true)
  const end = ex.hlinkEnd.getWorldPosition(new THREE.Vector3())
  const lug: THREE.Vector3 = ex.lugLocal.clone().applyMatrix4(ex.bucketPivot.matrixWorld)
  const gap = end.distanceTo(lug)
  // comprimento do cilindro
  const cyl = ex.cylinders[ex.cylinders.length - 1]
  console.log('curl', a.toFixed(2), '| tirante', gap.toFixed(3), '(alvo 0.340)', '| H-link', ex.hlink.rotation.x.toFixed(2))
}

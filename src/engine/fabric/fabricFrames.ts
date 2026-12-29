import * as THREE from 'three'
import { setFabricAxis, type FabricUniforms } from './fabricShader'

interface Panel {
  regionId: string
  mesh: THREE.Mesh
  uniforms: FabricUniforms
}

const LIMB = /^(left|right)-(sleeve|cuff|leg|leg-gripper)$/

/**
 * Runs the fabric grain along sleeves and legs. Cuffs and grippers share
 * the axis of the limb they belong to, so ribs continue across the seam.
 * Other panels keep the shared world-aligned projection.
 */
export function assignFabricFrames(panels: Panel[]): void {
  const limbs = new Map<string, Panel[]>()
  for (const panel of panels) {
    const match = LIMB.exec(panel.regionId)
    if (!match) continue
    const key = `${match[1]}-${match[2].startsWith('leg') ? 'leg' : 'sleeve'}`
    limbs.set(key, [...(limbs.get(key) ?? []), panel])
  }
  for (const [key, group] of limbs) {
    const main = group.find((panel) => /-(sleeve|leg)$/.test(panel.regionId)) ?? group[0]
    const frame = limbFrame(main.mesh, key.startsWith('left') ? 1 : -1, key.endsWith('sleeve'))
    if (!frame) continue
    for (const panel of group) setFabricAxis(panel.uniforms, frame.top, frame.bottom)
  }
}

function limbFrame(mesh: THREE.Mesh, outward: number, isSleeve: boolean): { top: THREE.Vector3; bottom: THREE.Vector3 } | null {
  const position = mesh.geometry.getAttribute('position')
  if (!position || position.count < 8) return null
  mesh.updateWorldMatrix(true, false)
  const points: THREE.Vector3[] = []
  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < position.count; i += 1) {
    const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
    points.push(p)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const span = maxY - minY
  if (span < 0.02) return null

  const slice = (at: number) => {
    const box = new THREE.Box3()
    const y = minY + span * at
    for (const p of points) if (Math.abs(p.y - y) < span * 0.05) box.expandByPoint(p)
    return box.isEmpty() ? null : box
  }
  // The lower part of a sleeve is a clean tube; higher up, raglan panels widen it.
  const low = slice(isSleeve ? 0.12 : 0.2)
  const high = slice(isSleeve ? 0.7 : 0.75)
  if (!low || !high) return null
  const size = low.getSize(new THREE.Vector3())
  const bottom = low.getCenter(new THREE.Vector3())
  const top = high.getCenter(new THREE.Vector3())
  if (isSleeve) {
    // Follow the outer silhouette, which the raglan extension does not affect.
    const half = size.x / 2
    top.x = outward > 0 ? high.max.x - half : high.min.x + half
  }
  return { top, bottom }
}

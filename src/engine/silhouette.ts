import * as THREE from 'three'
import type { SleeveBandTable } from '../types'

export interface ProjectionBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface SleeveFrame {
  shoulder: THREE.Vector3
  cuff: THREE.Vector3
  radius: number
}

export type RegionKind = 0 | 1 | 2 | 3 | 4 | 5

export interface ModelLandmarks {
  collarTop: number
  collarBottom: number
  shoulder: number
  armpit: number
  hemTop: number
  hemBottom: number
  cuff: number
  torsoMinX: number
  torsoMaxX: number
  collarMinX: number
  collarMaxX: number
  leftSleeveInnerX: number
  leftSleeveOuterX: number
  rightSleeveInnerX: number
  rightSleeveOuterX: number
}

export function regionKindFromMaterial(name: string): RegionKind {
  if (name.includes('LeftSleeve') || name.includes('LeftCuff')) return 1
  if (name.includes('RightSleeve') || name.includes('RightCuff')) return 2
  if (name.includes('Collar')) return 3
  if (name.includes('SidePanel')) return 4
  if (name.includes('Hem')) return 5
  return 0
}

export function computeProjectionBounds(
  root: THREE.Object3D,
  fallback: ProjectionBounds,
): ProjectionBounds {
  const bounds: ProjectionBounds = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  }
  const vertex = new THREE.Vector3()

  root.updateWorldMatrix(true, true)
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    if (materials.every((material) => material.name === 'Fabric_Interior' || material.name.startsWith('Detail_'))) {
      return
    }
    const position = object.geometry.getAttribute('position')
    if (!position) return
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld)
      bounds.minX = Math.min(bounds.minX, vertex.x)
      bounds.maxX = Math.max(bounds.maxX, vertex.x)
      bounds.minY = Math.min(bounds.minY, vertex.y)
      bounds.maxY = Math.max(bounds.maxY, vertex.y)
    }
  })

  if (!Number.isFinite(bounds.minX) || bounds.maxX - bounds.minX < 0.01) return fallback
  return bounds
}

export function computeModelLandmarks(root: THREE.Object3D): ModelLandmarks {
  const collar = materialBounds(root, 'Fabric_Collar')
  const torso = materialBounds(root, 'Fabric_Torso')
  const hem = materialBounds(root, 'Fabric_Hem')
  const leftSleeve = materialBounds(root, 'Fabric_WearerLeftSleeve')
  const rightSleeve = materialBounds(root, 'Fabric_WearerRightSleeve')
  const side = materialBounds(root, 'Fabric_WearerLeftSidePanel')

  return {
    collarTop: collar.maxY,
    collarBottom: collar.minY,
    shoulder: Math.max(leftSleeve.maxY, rightSleeve.maxY),
    armpit: side.maxY,
    hemTop: hem.maxY,
    hemBottom: hem.minY,
    cuff: Math.min(leftSleeve.minY, rightSleeve.minY),
    torsoMinX: torso.minX,
    torsoMaxX: torso.maxX,
    collarMinX: collar.minX,
    collarMaxX: collar.maxX,
    leftSleeveInnerX: leftSleeve.minX,
    leftSleeveOuterX: leftSleeve.maxX,
    rightSleeveInnerX: rightSleeve.maxX,
    rightSleeveOuterX: rightSleeve.minX,
  }
}

function materialBounds(
  root: THREE.Object3D,
  materialName: string,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  const vertex = new THREE.Vector3()
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    if (!materials.some((material) => material.name === materialName)) return
    const position = object.geometry.getAttribute('position')
    if (!position) return
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld)
      bounds.minX = Math.min(bounds.minX, vertex.x)
      bounds.maxX = Math.max(bounds.maxX, vertex.x)
      bounds.minY = Math.min(bounds.minY, vertex.y)
      bounds.maxY = Math.max(bounds.maxY, vertex.y)
    }
  })
  if (!Number.isFinite(bounds.minX)) {
    return { minX: -0.2, maxX: 0.2, minY: 0, maxY: 0.8 }
  }
  return bounds
}

export function computeSleeveFrames(root: THREE.Object3D): { left: SleeveFrame; right: SleeveFrame } {
  return {
    left: sleeveFrameFromMaterial(root, 'Fabric_WearerLeftSleeve', 1),
    right: sleeveFrameFromMaterial(root, 'Fabric_WearerRightSleeve', -1),
  }
}

function sleeveFrameFromMaterial(root: THREE.Object3D, materialName: string, sign: number): SleeveFrame {
  const points: THREE.Vector3[] = []
  const vertex = new THREE.Vector3()
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    if (!materials.some((material) => material.name === materialName)) return
    const position = object.geometry.getAttribute('position')
    if (!position) return
    for (let i = 0; i < position.count; i += 1) {
      points.push(vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld).clone())
    }
  })

  if (points.length === 0) {
    return {
      shoulder: new THREE.Vector3(sign * 0.27, 0.52, 0),
      cuff: new THREE.Vector3(sign * 0.31, 0.05, 0),
      radius: 0.045,
    }
  }

  let minY = Infinity
  let maxY = -Infinity
  for (const point of points) {
    minY = Math.min(minY, point.y)
    maxY = Math.max(maxY, point.y)
  }

  const shoulder = averageNearY(points, maxY, 0.045)
  const cuff = averageNearY(points, minY, 0.03)
  return {
    shoulder,
    cuff,
    radius: sleeveRadius(points, shoulder, cuff),
  }
}

function sleeveRadius(points: THREE.Vector3[], shoulder: THREE.Vector3, cuff: THREE.Vector3): number {
  const axis = cuff.clone().sub(shoulder)
  const axisLen = Math.max(axis.length(), 0.0001)
  const axisDir = axis.clone().multiplyScalar(1 / axisLen)
  const radii: number[] = []
  const radial = new THREE.Vector3()
  for (const point of points) {
    const along = point.clone().sub(shoulder).dot(axisDir) / axisLen
    if (along < 0.35 || along > 0.8) continue
    radial.copy(point).sub(shoulder).addScaledVector(axisDir, -along * axisLen)
    radii.push(Math.hypot(radial.x, radial.z))
  }
  if (radii.length === 0) return 0.045
  radii.sort((a, b) => a - b)
  return Math.max(0.02, radii[Math.floor(radii.length * 0.82)] ?? 0.045)
}

function averageNearY(points: THREE.Vector3[], targetY: number, window: number): THREE.Vector3 {
  const sum = new THREE.Vector3()
  let count = 0
  for (const point of points) {
    if (Math.abs(point.y - targetY) > window) continue
    sum.add(point)
    count += 1
  }
  return count > 0 ? sum.multiplyScalar(1 / count) : points[0].clone()
}

export function sleeveBandsToTexture(bands: SleeveBandTable): THREE.DataTexture {
  const bytes = new Uint8Array(bands.height * 4)
  for (let i = 0; i < bands.data.length; i += 1) {
    bytes[i] = Math.round(Math.min(1, Math.max(0, bands.data[i])) * 255)
  }
  const texture = new THREE.DataTexture(bytes, 1, bands.height, THREE.RGBAFormat)
  texture.flipY = false
  texture.colorSpace = THREE.NoColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.needsUpdate = true
  texture.unpackAlignment = 1
  return texture
}

export function emptySleeveBands(height = 2): SleeveBandTable {
  const data = new Float32Array(height * 4)
  for (let y = 0; y < height; y += 1) {
    data[y * 4] = 0.02
    data[y * 4 + 1] = 0.22
    data[y * 4 + 2] = 0.78
    data[y * 4 + 3] = 0.98
  }
  return { height, data }
}

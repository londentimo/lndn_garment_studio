import * as THREE from 'three'

/**
 * Shared studio lighting state. The rig turns with the camera azimuth so the
 * front, side and back of a garment receive the same exposure.
 */
export interface StudioLightingUniforms {
  uColorCheck: { value: number }
  /** Horizontal camera direction (x, z) that orients the light rig. */
  uStudioYaw: { value: THREE.Vector2 }
}

const OCCLUSION_ATTRIBUTE = 'studioOcclusion'

export function createStudioLightingUniforms(): StudioLightingUniforms {
  return {
    uColorCheck: { value: 0 },
    uStudioYaw: { value: new THREE.Vector2(0, 1) },
  }
}

const STUDIO_VERTEX_PARS = `
attribute float ${OCCLUSION_ATTRIBUTE};
varying float vStudioOcclusion;
`

const STUDIO_VERTEX_ASSIGN = `
vStudioOcclusion = ${OCCLUSION_ATTRIBUTE};
`

// All light is neutral grey. Irradiance is expressed as a multiplier on linear
// albedo, where 1.0 reproduces the source color exactly.
const STUDIO_FRAGMENT_PARS = `
uniform float uColorCheck;
uniform vec2 uStudioYaw;
varying float vStudioOcclusion;

const vec3 STUDIO_KEY_DIR = normalize(vec3(-0.55, 0.62, 0.78));
const vec3 STUDIO_FILL_DIR = normalize(vec3(0.85, 0.12, 0.55));
const float STUDIO_AMBIENT_SKY = 0.54;
const float STUDIO_AMBIENT_GROUND = 0.34;
const float STUDIO_KEY = 0.53;
const float STUDIO_FILL = 0.21;
const float STUDIO_OCCLUSION = 0.38;
const float STUDIO_SHEEN = 0.009;

// Wrapped diffuse approximates a large softbox with a gradual terminator.
float studioSoftbox(vec3 n, vec3 l, float wrap) {
  float d = clamp((dot(n, l) + wrap) / (1.0 + wrap), 0.0, 1.0);
  return d * d * (1.6 - 0.6 * d);
}

// Compresses irradiance above the knee so highlights never clip.
float studioShoulder(float x) {
  const float knee = 0.91;
  if (x <= knee) return x;
  float range = 1.0 - knee;
  return knee + range * (1.0 - exp(-(x - knee) / range));
}

vec3 studioShade(vec3 albedo, vec3 viewNormal, float sheenScale) {
  vec3 worldNormal = normalize((vec4(viewNormal, 0.0) * viewMatrix).xyz);
  vec3 forward = vec3(uStudioYaw.x, 0.0, uStudioYaw.y);
  vec3 right = vec3(forward.z, 0.0, -forward.x);
  vec3 n = vec3(dot(worldNormal, right), worldNormal.y, dot(worldNormal, forward));

  float occlusion = 1.0 - STUDIO_OCCLUSION * clamp(vStudioOcclusion, 0.0, 1.0);
  float ambient = mix(STUDIO_AMBIENT_GROUND, STUDIO_AMBIENT_SKY, n.y * 0.5 + 0.5);
  float key = studioSoftbox(n, STUDIO_KEY_DIR, 0.45);
  float fill = studioSoftbox(n, STUDIO_FILL_DIR, 0.6);
  float facing = clamp(viewNormal.z, 0.0, 1.0);
  float contour = mix(0.86, 1.0, smoothstep(0.0, 0.75, facing));

  float irradiance = (ambient * occlusion + (STUDIO_KEY * key + STUDIO_FILL * fill) * mix(1.0, occlusion, 0.6)) * contour;
  vec3 lit = albedo * studioShoulder(irradiance);

  // Restrained neutral sheen keeps form readable on very dark fabric.
  vec3 halfway = normalize(STUDIO_KEY_DIR + vec3(0.0, 0.0, 1.0));
  float lobe = pow(max(dot(n, halfway), 0.0), 6.0);
  float peak = max(albedo.r, max(albedo.g, albedo.b));
  float sheen = STUDIO_SHEEN * sheenScale * (0.25 + 0.75 * lobe) * occlusion * contour;
  sheen *= 1.0 - smoothstep(0.0, 0.35, peak) * 0.85;
  return min(lit + vec3(sheen), vec3(1.0));
}
`

function lightingBody(sheenScale: number): string {
  return `
vec3 outgoingLight = uColorCheck > 0.5
  ? diffuseColor.rgb
  : studioShade(diffuseColor.rgb, normal, ${sheenScale.toFixed(2)});
`
}

/** Replaces the built-in PBR accumulation with the calibrated studio model. */
export function injectStudioLighting(
  shader: THREE.WebGLProgramParametersWithUniforms,
  uniforms: StudioLightingUniforms,
  sheenScale = 1,
  body = lightingBody(sheenScale),
): void {
  shader.uniforms.uColorCheck = uniforms.uColorCheck
  shader.uniforms.uStudioYaw = uniforms.uStudioYaw
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${STUDIO_VERTEX_PARS}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${STUDIO_VERTEX_ASSIGN}`)
  const start = shader.fragmentShader.indexOf('#include <lights_physical_fragment>')
  const marker = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;'
  const end = shader.fragmentShader.indexOf(marker)
  if (start < 0 || end < 0) throw new Error('Studio lighting shader is incompatible with this three.js version.')
  shader.fragmentShader =
    shader.fragmentShader.slice(0, start) + body + shader.fragmentShader.slice(end + marker.length)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${STUDIO_FRAGMENT_PARS}`)
    .replace('#include <tonemapping_fragment>', '')
}

export function applyDetailShader(material: THREE.MeshStandardMaterial, uniforms: StudioLightingUniforms): void {
  material.onBeforeCompile = (shader) => injectStudioLighting(shader, uniforms, 1.5)
  material.customProgramCacheKey = () => 'garment-detail-studio-v1'
  material.needsUpdate = true
}

const RAY_COUNT = 32
const RAY_STEPS = 14

/**
 * Computes soft ambient occlusion per vertex from a coarse occupancy grid of
 * the fabric. The result is stored in a separate attribute; positions, normals
 * and UVs are left untouched.
 */
export function computeStudioOcclusion(root: THREE.Object3D, meshes: THREE.Mesh[]): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const count = object.geometry.getAttribute('position')?.count ?? 0
    object.geometry.setAttribute(OCCLUSION_ATTRIBUTE, new THREE.BufferAttribute(new Float32Array(count), 1))
  })
  if (meshes.length === 0) return
  root.updateWorldMatrix(true, true)
  const bounds = new THREE.Box3()
  for (const mesh of meshes) bounds.expandByObject(mesh)
  const size = bounds.getSize(new THREE.Vector3())
  const extent = Math.max(size.x, size.y, size.z)
  if (!Number.isFinite(extent) || extent <= 0) return

  const cell = extent / 96
  const reach = extent * 0.16
  const pad = cell * 2
  const origin = bounds.min.clone().subScalar(pad)
  const nx = Math.ceil((size.x + pad * 2) / cell) + 1
  const ny = Math.ceil((size.y + pad * 2) / cell) + 1
  const nz = Math.ceil((size.z + pad * 2) / cell) + 1
  const grid = new Uint8Array(nx * ny * nz)

  const mark = (x: number, y: number, z: number) => {
    const i = Math.floor((x - origin.x) / cell)
    const j = Math.floor((y - origin.y) / cell)
    const k = Math.floor((z - origin.z) / cell)
    grid[(k * ny + j) * nx + i] = 1
  }

  const worlds: Float32Array[] = []
  const v = new THREE.Vector3()
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position')
    const world = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i += 1) {
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
      world[i * 3] = v.x
      world[i * 3 + 1] = v.y
      world[i * 3 + 2] = v.z
    }
    worlds.push(world)
    const index = mesh.geometry.getIndex()
    const count = index ? index.count : position.count
    for (let t = 0; t + 2 < count; t += 3) {
      const a = (index ? index.getX(t) : t) * 3
      const b = (index ? index.getX(t + 1) : t + 1) * 3
      const c = (index ? index.getX(t + 2) : t + 2) * 3
      const ux = world[b] - world[a], uy = world[b + 1] - world[a + 1], uz = world[b + 2] - world[a + 2]
      const wx = world[c] - world[a], wy = world[c + 1] - world[a + 1], wz = world[c + 2] - world[a + 2]
      const edge = Math.max(Math.hypot(ux, uy, uz), Math.hypot(wx, wy, wz), Math.hypot(ux - wx, uy - wy, uz - wz))
      const steps = Math.min(24, Math.max(1, Math.ceil(edge / (cell * 0.7))))
      for (let s = 0; s <= steps; s += 1) {
        for (let r = 0; r <= steps - s; r += 1) {
          const fs = s / steps
          const fr = r / steps
          mark(world[a] + ux * fs + wx * fr, world[a + 1] + uy * fs + wy * fr, world[a + 2] + uz * fs + wz * fr)
        }
      }
    }
  }

  // Cosine-weighted hemisphere samples in tangent space.
  const rays = new Float32Array(RAY_COUNT * 3)
  for (let i = 0; i < RAY_COUNT; i += 1) {
    const r = Math.sqrt((i + 0.5) / RAY_COUNT) * 0.92
    const angle = i * 2.399963
    rays[i * 3] = r * Math.cos(angle)
    rays[i * 3 + 1] = r * Math.sin(angle)
    rays[i * 3 + 2] = Math.sqrt(1 - r * r)
  }

  const normalMatrix = new THREE.Matrix3()
  const n = new THREE.Vector3()
  const t1 = new THREE.Vector3()
  const t2 = new THREE.Vector3()
  const cache = new Map<string, number>()

  meshes.forEach((mesh, m) => {
    const world = worlds[m]
    const normal = mesh.geometry.getAttribute('normal')
    if (!normal) return
    normalMatrix.getNormalMatrix(mesh.matrixWorld)
    const values = new Float32Array(normal.count)
    for (let i = 0; i < normal.count; i += 1) {
      const px = world[i * 3], py = world[i * 3 + 1], pz = world[i * 3 + 2]
      n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize()
      const key = `${Math.round(px / cell)},${Math.round(py / cell)},${Math.round(pz / cell)},${Math.round(n.x * 4)},${Math.round(n.y * 4)},${Math.round(n.z * 4)}`
      const cached = cache.get(key)
      if (cached !== undefined) {
        values[i] = cached
        continue
      }
      if (Math.abs(n.y) < 0.9) t1.set(0, 1, 0)
      else t1.set(1, 0, 0)
      t1.cross(n).normalize()
      t2.crossVectors(n, t1)
      const ox = px + n.x * cell * 1.8 - origin.x
      const oy = py + n.y * cell * 1.8 - origin.y
      const oz = pz + n.z * cell * 1.8 - origin.z
      let hit = 0
      for (let r = 0; r < RAY_COUNT; r += 1) {
        const rx = rays[r * 3], ry = rays[r * 3 + 1], rz = rays[r * 3 + 2]
        const dx = t1.x * rx + t2.x * ry + n.x * rz
        const dy = t1.y * rx + t2.y * ry + n.y * rz
        const dz = t1.z * rx + t2.z * ry + n.z * rz
        for (let s = 1; s <= RAY_STEPS; s += 1) {
          const f = s / RAY_STEPS
          const dist = reach * f
          const gi = Math.floor((ox + dx * dist) / cell)
          const gj = Math.floor((oy + dy * dist) / cell)
          const gk = Math.floor((oz + dz * dist) / cell)
          if (gi < 0 || gj < 0 || gk < 0 || gi >= nx || gj >= ny || gk >= nz) break
          if (grid[(gk * ny + gj) * nx + gi]) {
            hit += 1 - f * f
            break
          }
        }
      }
      values[i] = hit / RAY_COUNT
      cache.set(key, values[i])
    }
    mesh.geometry.setAttribute(OCCLUSION_ATTRIBUTE, new THREE.BufferAttribute(values, 1))
  })
  smoothOcclusion(meshes, worlds, cell)
}

function smoothOcclusion(meshes: THREE.Mesh[], worlds: Float32Array[], cell: number): void {
  const radius = cell * 2
  const buckets = new Map<number, { sum: number; count: number }>()
  const hash = (i: number, j: number, k: number) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512)
  const coords = (w: Float32Array, i: number) => [
    Math.floor(w[i * 3] / radius),
    Math.floor(w[i * 3 + 1] / radius),
    Math.floor(w[i * 3 + 2] / radius),
  ]
  meshes.forEach((mesh, m) => {
    const attr = mesh.geometry.getAttribute(OCCLUSION_ATTRIBUTE)
    if (!attr) return
    for (let i = 0; i < attr.count; i += 1) {
      const [a, b, c] = coords(worlds[m], i)
      const key = hash(a, b, c)
      const bucket = buckets.get(key) ?? { sum: 0, count: 0 }
      bucket.sum += attr.getX(i)
      bucket.count += 1
      buckets.set(key, bucket)
    }
  })
  // Trilinear lookup of bucket averages removes voxel noise across panel seams.
  meshes.forEach((mesh, m) => {
    const attr = mesh.geometry.getAttribute(OCCLUSION_ATTRIBUTE)
    if (!attr) return
    const w = worlds[m]
    for (let i = 0; i < attr.count; i += 1) {
      const x = w[i * 3] / radius - 0.5, y = w[i * 3 + 1] / radius - 0.5, z = w[i * 3 + 2] / radius - 0.5
      const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z)
      let sum = 0
      let weight = 0
      for (let o = 0; o < 8; o += 1) {
        const ox = o & 1, oy = (o >> 1) & 1, oz = (o >> 2) & 1
        const bucket = buckets.get(hash(x0 + ox, y0 + oy, z0 + oz))
        if (!bucket) continue
        const wt = (ox ? x - x0 : 1 - (x - x0)) * (oy ? y - y0 : 1 - (y - y0)) * (oz ? z - z0 : 1 - (z - z0))
        sum += (bucket.sum / bucket.count) * wt
        weight += wt
      }
      if (weight > 0) attr.setX(i, sum / weight)
    }
  })
}

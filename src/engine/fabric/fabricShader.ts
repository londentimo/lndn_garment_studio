import * as THREE from 'three'
import { FABRIC_PRESETS, type FabricPattern, type FabricPresetId } from '../../materials/fabricPresets'
import { getFabricMaps } from './fabricTextures'

/** Per-region fabric state. Switching presets only updates these uniforms. */
export interface FabricUniforms {
  uFabricMicro: { value: THREE.Texture | null }
  uFabricSurface: { value: THREE.Texture | null }
  /** World to panel space; +Y runs along the panel. */
  uFabricFrame: { value: THREE.Matrix3 }
  /** Micro tiles per metre, micro period (m), normal strength, cavity. */
  uFabricMicroParams: { value: THREE.Vector4 }
  uFabricSurfaceParams: { value: THREE.Vector4 }
  /** Pattern kind, repeats per metre, strength. */
  uFabricPattern: { value: THREE.Vector3 }
  /** Shared reveal of mid-scale detail, 0 in full view to 1 when zoomed in. */
  uFabricZoom: { value: number }
  /** Lustre and bloom. */
  uFabricForm: { value: THREE.Vector2 }
  /** Roughness, roughness variation, specular strength, anisotropy. */
  uFabricLobe: { value: THREE.Vector4 }
  /** Sheen strength, sheen roughness, sheen tint, overall strength. */
  uFabricSheen: { value: THREE.Vector4 }
}

const PATTERN_INDEX: Record<FabricPattern, number> = { none: 0, mesh: 1, ripstop: 2, rib: 3 }

export function createFabricUniforms(): FabricUniforms {
  return {
    uFabricMicro: { value: null },
    uFabricSurface: { value: null },
    uFabricFrame: { value: new THREE.Matrix3() },
    uFabricMicroParams: { value: new THREE.Vector4(1, 1, 0, 0) },
    uFabricSurfaceParams: { value: new THREE.Vector4(1, 1, 0, 0) },
    uFabricPattern: { value: new THREE.Vector3(0, 1, 0) },
    uFabricZoom: { value: 0 },
    uFabricForm: { value: new THREE.Vector2() },
    uFabricLobe: { value: new THREE.Vector4(1, 0, 0, 0) },
    uFabricSheen: { value: new THREE.Vector4() },
  }
}

export function setFabricPreset(uniforms: FabricUniforms, id: FabricPresetId, strength = 1): void {
  const p = FABRIC_PRESETS[id]
  const maps = getFabricMaps(p)
  const pitch = p.pitchMm / 1000
  // Fade by the finest repeat: two threads per weave cell, three stitches per rib cell.
  const period = p.structure === 'plain-weave' ? pitch / 2 : p.structure === 'rib' ? pitch / 3 : pitch
  uniforms.uFabricMicro.value = maps.micro
  uniforms.uFabricSurface.value = maps.surface
  uniforms.uFabricMicroParams.value.set(1 / (pitch * p.repeats), period, p.normalStrength, p.cavity)
  uniforms.uFabricSurfaceParams.value.set(1000 / p.surfaceTileMm, p.surfaceFeatureMm / 1000, p.surfaceNormal, p.surfaceCavity)
  uniforms.uFabricPattern.value.set(PATTERN_INDEX[p.pattern], 1000 / p.patternPitchMm, p.patternStrength)
  uniforms.uFabricForm.value.set(p.lustre, p.bloom)
  uniforms.uFabricLobe.value.set(p.roughness, p.roughnessVariation, p.specular, p.anisotropy)
  uniforms.uFabricSheen.value.set(p.sheen, p.sheenRoughness, p.sheenTint, strength)
}

/** Maps camera zoom to the reveal of mid-scale fabric detail. */
export function fabricZoomReveal(zoom: number): number {
  return THREE.MathUtils.smoothstep(zoom, 1.2, 3.5)
}

/** Aligns the fabric grain of a limb panel with its axis. */
export function setFabricAxis(uniforms: FabricUniforms, start: THREE.Vector3, end: THREE.Vector3): void {
  const y = start.clone().sub(end)
  if (y.lengthSq() < 1e-8) return
  y.normalize()
  if (y.y < 0) y.negate()
  const z = new THREE.Vector3(0, 0, 1).addScaledVector(y, -y.z).normalize()
  const x = new THREE.Vector3().crossVectors(y, z)
  uniforms.uFabricFrame.value.set(x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z)
}

// Expects the studio lighting constants and vGarmentWorldPos.
const FABRIC_PARS = `
uniform sampler2D uFabricMicro;
uniform sampler2D uFabricSurface;
uniform mat3 uFabricFrame;
uniform vec4 uFabricMicroParams;
uniform vec4 uFabricSurfaceParams;
uniform vec3 uFabricPattern;
uniform float uFabricZoom;
uniform vec2 uFabricForm;
uniform vec4 uFabricLobe;
uniform vec4 uFabricSheen;

const float FABRIC_LUSTRE_MEAN = 0.3;
const float FABRIC_BLOOM_MEAN = 0.22;
// Share of mid-scale detail that remains in the full-garment view.
const float FABRIC_DISTANT = 0.18;

float fabricReveal() {
  return mix(FABRIC_DISTANT, 1.0, uFabricZoom);
}

vec4 fabricDecode(vec4 t) {
  return (t * 255.0 - 128.0) / 127.0;
}

// Fades a periodic layer out well before it nears the pixel Nyquist limit.
float fabricResolve(float period, float footprint) {
  float pixels = period / max(footprint, 1e-7);
  return smoothstep(3.5, 8.0, pixels);
}

float fabricFootprint(vec2 dx, vec2 dy) {
  float a = length(dx), b = length(dy);
  return max(max(a, b) * 0.6, min(a, b));
}

struct FabricSample {
  vec3 slope;
  float cavity;
  float rough;
  float lost;
  float pattern;
};

void fabricLayer(sampler2D map, vec4 params, vec2 uv, vec2 dx, vec2 dy, float footprint, vec3 t, vec3 b, float w, inout FabricSample s) {
  float vis = fabricResolve(params.y, footprint);
  s.lost += (1.0 - vis) * w;
  if (vis <= 0.0) return;
  vec4 m = fabricDecode(textureGrad(map, uv, dx, dy)) * (vis * w);
  s.slope += (t * m.x + b * m.y) * params.z;
  s.cavity += m.z * params.w;
  s.rough += m.w;
}

// Attenuation of a pure sinusoid sampled with f periods per pixel.
float fabricWave(float f) {
  return 1.0 - smoothstep(0.2, 0.34, f);
}

// Box-filtered pulse train of duty d, returned with its mean removed.
float fabricPulse(float x, float f, float d) {
  f = max(f, 1e-4);
  vec2 e = vec2(x - 0.5 * f, x + 0.5 * f) + 0.5 * d;
  vec2 i = floor(e) * d + min(fract(e), vec2(d));
  return (i.y - i.x) / f - d;
}

// Returns (cavity, slope x, slope y) for the coarser structure, all zero-mean.
vec3 fabricPattern(vec2 p, vec2 dx, vec2 dy) {
  float kind = uFabricPattern.x;
  if (kind < 0.5) return vec3(0.0);
  float scale = uFabricPattern.y;
  vec2 q = p * scale;
  vec2 f = vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))) * scale;
  float amp = uFabricPattern.z * fabricReveal();
  const float TAU = 6.2831853;
  if (kind < 1.5) {
    // Staggered mesh cells of an engineered knit.
    vec2 g = vec2(q.x + q.y, q.x - q.y) * 0.7071;
    float k = fabricWave(length(f) * 0.7071);
    vec2 c = cos(TAU * g);
    vec2 sn = sin(TAU * g);
    float sx = (sn.x * c.y + c.x * sn.y) * 0.7071;
    float sy = (sn.x * c.y - c.x * sn.y) * 0.7071;
    return vec3(c.x * c.y * 1.4, sx * 0.5, sy * 0.5) * k * amp;
  }
  if (kind < 2.5) {
    float d = 0.16;
    vec2 l = vec2(fabricPulse(q.x, f.x, d), fabricPulse(q.y, f.y, d));
    vec2 k = vec2(fabricWave(f.x * 1.3), fabricWave(f.y * 1.3));
    // Partly compensate thin lines as they shrink below a pixel.
    vec2 gain = 1.6 + 3.0 * min(f, vec2(0.2));
    return vec3(-dot(l * k, gain), 0.0, 0.0) * amp;
  }
  float k = fabricWave(f.x);
  float ph = TAU * q.x;
  return vec3(cos(ph) * 0.8, sin(ph) * 0.8, 0.0) * k * amp;
}

void fabricPlane(vec2 p, vec2 dx, vec2 dy, vec3 t, vec3 b, float w, inout FabricSample s) {
  float footprint = fabricFootprint(dx, dy);
  float sm = uFabricMicroParams.x;
  float ss = uFabricSurfaceParams.x;
  fabricLayer(uFabricMicro, uFabricMicroParams, p * sm, dx * sm, dy * sm, footprint, t, b, w, s);
  float keep = s.lost;
  vec4 surface = uFabricSurfaceParams * vec4(1.0, 1.0, fabricReveal(), fabricReveal());
  fabricLayer(uFabricSurface, surface, p * ss, dx * ss, dy * ss, footprint, t, b, w, s);
  s.lost = keep;
  vec3 pat = fabricPattern(p, dx, dy) * w;
  s.pattern += pat.x;
  s.slope += t * pat.y + b * pat.z;
}

// Triplanar projection in metres keeps one physical scale on every panel and
// never reads the artwork UVs.
FabricSample fabricSample(vec3 worldPos, vec3 worldNormal) {
  FabricSample s = FabricSample(vec3(0.0), 0.0, 0.0, 0.0, 0.0);
  vec3 p = uFabricFrame * worldPos;
  vec3 n = uFabricFrame * worldNormal;
  vec3 dpx = dFdx(p);
  vec3 dpy = dFdy(p);
  // Favour the projection that faces the camera, so the visible surface keeps
  // one continuous, unforeshortened pattern.
  vec3 toCam = abs(uFabricFrame * vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
  vec3 w = abs(n) * (vec3(0.6) + 0.9 * toCam * vec3(1.0, 0.7, 1.0));
  w = w * w; w = w * w; w = w * w;
  w /= max(w.x + w.y + w.z, 1e-6);
  w = max(w - 0.02, 0.0);
  w /= max(w.x + w.y + w.z, 1e-6);
  if (w.z > 0.0) fabricPlane(p.xy, dpx.xy, dpy.xy, vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), w.z, s);
  if (w.x > 0.0) fabricPlane(p.zy, dpx.zy, dpy.zy, vec3(0.0, 0.0, 1.0), vec3(0.0, 1.0, 0.0), w.x, s);
  if (w.y > 0.0) fabricPlane(p.xz, dpx.xz, dpy.xz, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), w.y, s);
  s.slope = s.slope * uFabricFrame;
  return s;
}

vec3 fabricToRig(vec3 w) {
  vec3 forward = vec3(uStudioYaw.x, 0.0, uStudioYaw.y);
  vec3 right = vec3(forward.z, 0.0, -forward.x);
  return vec3(dot(w, right), w.y, dot(w, forward));
}

// Broad fibre lobe. Rougher fabric spreads the same energy over a wider area.
float fabricLobe(vec3 n, vec3 t, vec3 b, vec3 h, float rough, float aniso) {
  float nh = max(dot(n, h), 1e-3);
  float e = mix(20.0, 3.5, smoothstep(0.4, 1.0, rough));
  float ex = e * (1.0 - aniso * 0.55);
  float ey = e * (1.0 + aniso * 1.2);
  float th = dot(t, h) / nh;
  float bh = dot(b, h) / nh;
  float d = exp(-0.5 * (ex * th * th + ey * bh * bh));
  return d * pow(e / 6.0, 0.65);
}

// Grazing-angle scatter from protruding fibres, in the spirit of a Charlie lobe.
float fabricClothSheen(float nv, float rough) {
  float g = 1.0 - nv;
  return pow(g, mix(3.2, 1.6, rough)) * smoothstep(0.0, 0.18, nv + 0.04);
}

vec3 fabricShade(vec3 albedo, vec3 viewNormal) {
  vec3 worldNormal = normalize((vec4(viewNormal, 0.0) * viewMatrix).xyz);
  vec3 n = fabricToRig(worldNormal);
  float strength = uFabricSheen.w;
  FabricSample s = fabricSample(vGarmentWorldPos, worldNormal);
  vec3 slope = fabricToRig(s.slope) * strength;
  slope -= n * dot(slope, n);
  vec3 dn = normalize(n + slope);
  float cavity = (s.cavity + s.pattern) * strength;
  float roughOffset = s.rough * strength;

  float occlusion = 1.0 - STUDIO_OCCLUSION * clamp(vStudioOcclusion, 0.0, 1.0);
  float ambient = mix(STUDIO_AMBIENT_GROUND, STUDIO_AMBIENT_SKY, n.y * 0.5 + 0.5);
  float key = studioSoftbox(n, STUDIO_KEY_DIR, 0.45);
  float fill = studioSoftbox(n, STUDIO_FILL_DIR, 0.6);
  float facing = clamp(viewNormal.z, 0.0, 1.0);
  float contour = mix(0.86, 1.0, smoothstep(0.0, 0.75, facing));
  float irradiance = (ambient * occlusion + (STUDIO_KEY * key + STUDIO_FILL * fill) * mix(1.0, occlusion, 0.6)) * contour;

  // Zero-mean relief keeps the average exposure of the calibrated studio light.
  vec3 reliefDir = normalize(STUDIO_KEY_DIR + vec3(-0.25, -0.1, -0.3));
  float relief = dot(slope, reliefDir) * (0.9 + 1.3 * key) + dot(slope, STUDIO_FILL_DIR) * 0.3;

  vec3 v = fabricToRig(normalize((vec4(0.0, 0.0, 1.0, 0.0) * viewMatrix).xyz));
  vec3 h = normalize(STUDIO_KEY_DIR + v);
  float peak = max(albedo.r, max(albedo.g, albedo.b));
  float guard = 1.0 - smoothstep(0.0, 0.35, peak) * 0.85;

  // Unresolved micro detail widens the lobe instead of aliasing.
  float rough = clamp(uFabricLobe.x + roughOffset * uFabricLobe.y + s.lost * 0.03, 0.4, 1.0);
  float aniso = uFabricLobe.w;
  vec3 grain = fabricToRig(vec3(0.0, 1.0, 0.0) * uFabricFrame);
  vec3 b = grain - dn * dot(grain, dn);
  b = dot(b, b) > 1e-4 ? normalize(b) : normalize(cross(dn, vec3(1.0, 0.0, 0.0)));
  vec3 t = cross(b, dn);
  float lobe = fabricLobe(dn, t, b, h, rough, aniso);
  float fillLobe = fabricLobe(dn, t, b, normalize(STUDIO_FILL_DIR + v), rough, aniso);
  float spec = (lobe + 0.35 * fillLobe) * uFabricLobe.z;

  float nv = clamp(dot(dn, v), 0.0, 1.0);
  float sheen = fabricClothSheen(nv, uFabricSheen.y) * (0.4 + 0.8 * key) * uFabricSheen.x;

  // Lustre and bloom move light around the garment without shifting its average.
  float lustreLobe = exp(-14.0 * (1.0 - max(dot(dn, h), 0.0))) + 0.5 * exp(-14.0 * (1.0 - max(dot(dn, normalize(STUDIO_FILL_DIR + v)), 0.0)));
  float bloomLobe = 1.0 - smoothstep(0.25, 0.95, clamp(dot(n, v), 0.0, 1.0));
  float form = (uFabricForm.x * (lustreLobe - FABRIC_LUSTRE_MEAN) + uFabricForm.y * (bloomLobe - FABRIC_BLOOM_MEAN)) * strength;
  float detail = relief + cavity;
  float modulation = 1.0 + clamp(detail + form, -0.35, 0.35);
  vec3 lit = albedo * studioShoulder(irradiance) * modulation;

  float fibre = 1.0 + clamp(detail * 3.5 + form * 3.0, -0.6, 0.6);
  float base = STUDIO_SHEEN * occlusion * fibre;
  float neutral = base * (0.2 + 0.85 * spec) * contour;
  float cloth = base * 0.9 * sheen;

  vec3 tint = mix(vec3(1.0), albedo / max(peak, 0.02), uFabricSheen.z * smoothstep(0.0, 0.08, peak));
  vec3 added = (vec3(neutral) + tint * cloth) * guard;
  return min(lit + added, vec3(1.0));
}
`

// Color check bypasses every fabric effect so source colors stay exact.
export const FABRIC_LIGHTING_BODY = `
vec3 outgoingLight = uColorCheck > 0.5
  ? diffuseColor.rgb
  : fabricShade(diffuseColor.rgb, normal);
`

/** Adds fabric shading. Call after injectStudioLighting. */
export function injectFabricShader(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: FabricUniforms): void {
  Object.assign(shader.uniforms, uniforms)
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <lights_pars_begin>',
    `#include <lights_pars_begin>\n${FABRIC_PARS}`,
  )
}

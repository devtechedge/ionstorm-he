import * as THREE from 'three';
import { tileableFbm, tileableGradient } from './noise';
import type { MissionDef } from './types';

export type EnvironmentMood = MissionDef['environmentMood'];

export interface TerrainPalette {
  sand: number;
  grassA: number;
  grassB: number;
  rockA: number;
  rockB: number;
  snowLine: number;
  waterDeep: number;
  waterShallow: number;
}

export interface AtmosphereParams {
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  bakeAltitude: number;
  rayleigh: number;
  turbidity: number;
  ozone: number;
  sunIntensity: number;
  exposure: number;
  fogDensity: number;
  fogHeightFalloff: number;
  fogBaseAltitude: number;
  fogMax: number;
  fogTint: number;
  stars: number;
  cloudShadow: number;
  waveAmplitude: number;
  whitecap: number;
  cloudCover: number;
  cloudAltitude: number;
  cloudAlbedo: number;
  terrain: TerrainPalette;
}

export const ATMOSPHERE_PARAMS: Record<EnvironmentMood, AtmosphereParams> = {
  amber_dawn: {
    sunElevationDeg: 7,
    sunAzimuthDeg: 36,
    bakeAltitude: 600,
    rayleigh: 1.0,
    turbidity: 2.4,
    ozone: 1.0,
    sunIntensity: 22,
    exposure: 0.62,
    fogDensity: 0.000085,
    fogHeightFalloff: 0.00055,
    fogBaseAltitude: 0,
    fogMax: 0.97,
    fogTint: 0xffffff,
    stars: 0,
    cloudShadow: 0.42,
    waveAmplitude: 0.55,
    whitecap: 0.12,
    cloudCover: 0.42,
    cloudAltitude: 1250,
    cloudAlbedo: 0.9,
    terrain: {
      sand: 0xb9a27c,
      grassA: 0x4a5a34,
      grassB: 0x6b6a3c,
      rockA: 0x5d554c,
      rockB: 0x7a6e62,
      snowLine: 940,
      waterDeep: 0x0b2a44,
      waterShallow: 0x1f6f78,
    },
  },
  cobalt_squall: {
    sunElevationDeg: 30,
    sunAzimuthDeg: -38,
    bakeAltitude: 600,
    rayleigh: 1.15,
    turbidity: 7.0,
    ozone: 1.0,
    sunIntensity: 12,
    exposure: 0.6,
    fogDensity: 0.00024,
    fogHeightFalloff: 0.0005,
    fogBaseAltitude: 0,
    fogMax: 0.98,
    fogTint: 0xc4d0de,
    stars: 0,
    cloudShadow: 0.7,
    waveAmplitude: 1.15,
    whitecap: 0.85,
    cloudCover: 0.95,
    cloudAltitude: 1050,
    cloudAlbedo: 0.52,
    terrain: {
      sand: 0x6f6c63,
      grassA: 0x2f3d2c,
      grassB: 0x3f4a34,
      rockA: 0x3d4046,
      rockB: 0x52565c,
      snowLine: 1050,
      waterDeep: 0x0a1f33,
      waterShallow: 0x1d4a55,
    },
  },
  ion_dusk: {
    sunElevationDeg: 4.2,
    sunAzimuthDeg: 44,
    bakeAltitude: 600,
    rayleigh: 1.2,
    turbidity: 3.4,
    ozone: 1.7,
    sunIntensity: 24,
    exposure: 0.78,
    fogDensity: 0.00011,
    fogHeightFalloff: 0.0006,
    fogBaseAltitude: 0,
    fogMax: 0.97,
    fogTint: 0xffffff,
    stars: 0,
    cloudShadow: 0.45,
    waveAmplitude: 0.7,
    whitecap: 0.2,
    cloudCover: 0.55,
    cloudAltitude: 1180,
    cloudAlbedo: 0.82,
    terrain: {
      sand: 0x8f7f72,
      grassA: 0x3b4430,
      grassB: 0x55553a,
      rockA: 0x4a4448,
      rockB: 0x675c60,
      snowLine: 990,
      waterDeep: 0x0c2238,
      waterShallow: 0x24586a,
    },
  },
  black_zenith: {
    sunElevationDeg: 24,
    sunAzimuthDeg: -20,
    bakeAltitude: 42000,
    rayleigh: 1.0,
    turbidity: 1.2,
    ozone: 1.0,
    sunIntensity: 30,
    exposure: 1.0,
    fogDensity: 0.00005,
    fogHeightFalloff: 0.0004,
    fogBaseAltitude: -1800,
    fogMax: 0.95,
    fogTint: 0xffffff,
    stars: 1.4,
    cloudShadow: 0.25,
    waveAmplitude: 0.5,
    whitecap: 0.1,
    cloudCover: 0.12,
    cloudAltitude: 420,
    cloudAlbedo: 0.8,
    terrain: {
      sand: 0x9a8f80,
      grassA: 0x3f4a36,
      grassB: 0x5a5c40,
      rockA: 0x55514d,
      rockB: 0x716a66,
      snowLine: 250,
      waterDeep: 0x081c33,
      waterShallow: 0x1c5066,
    },
  },
};

export interface AtmosphereUniforms {
  uSkyTex: { value: THREE.Texture };
  uIrrTex: { value: THREE.Texture };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uFogParams: { value: THREE.Vector4 };
  uFogTint: { value: THREE.Color };
  uTime: { value: number };
  uNoiseTex: { value: THREE.Texture };
  uWaveTex: { value: THREE.Texture };
  uHeightTex: { value: THREE.Texture };
  uHeightParams: { value: THREE.Vector4 };
  uCloudShadow: { value: number };
  uCloudAlt: { value: number };
  uSkyEncoded: { value: number };
}

/** Sky equirect lookup (uSkyTex is declared here so every consumer gets it exactly once). */
export const SKY_GLSL = /* glsl */ `
uniform sampler2D uSkyTex;
vec3 skyLookup(vec3 dir) {
  float u = atan(dir.z, dir.x) * 0.15915494 + 0.5;
  float v = asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5;
  vec3 c = texture2D(uSkyTex, vec2(u, v)).rgb;
  #ifdef SKY_ENCODED
    c = c * c * 16.0;
  #endif
  return c;
}
`;

/** Exponential height fog whose in-scatter colour is the sky at the horizon in the view azimuth. */
export const AERIAL_GLSL = /* glsl */ `
uniform vec4 uFogParams;
uniform vec3 uFogTint;
vec3 aerialApply(vec3 color, vec3 worldPos, vec3 camPos) {
  vec3 toFrag = worldPos - camPos;
  float dist = length(toFrag);
  vec3 dir = toFrag / max(dist, 0.001);
  float b = uFogParams.y;
  float dens0 = uFogParams.x * exp(-b * max(camPos.y - uFogParams.z, 0.0));
  float dy = dir.y * dist;
  float tau = dens0 * dist;
  if (abs(dy) > 1.0) {
    tau = dens0 * dist * (1.0 - exp(-b * dy)) / (b * dy);
  }
  float f = min(1.0 - exp(-tau), uFogParams.w);
  vec3 hd = normalize(vec3(dir.x, 0.035 + 0.3 * max(dir.y, 0.0), dir.z));
  vec3 inscatter = skyLookup(hd) * uFogTint;
  #ifdef TONE_MAPPING
    inscatter = linearToOutputTexel(vec4(toneMapping(inscatter), 1.0)).rgb;
  #endif
  return mix(color, inscatter, f);
}
`;

export const OUTPUT_GLSL = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

const BAKE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Single-scattering Rayleigh + Mie + ozone atmosphere raymarched into an equirect map. */
const BAKE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform vec3 uSunDir;
uniform float uCamAlt;
uniform float uRayleigh;
uniform float uTurbidity;
uniform float uOzone;
uniform float uSunIntensity;

const float PI = 3.14159265;
const float RE = 6360e3;
const float RA = 6420e3;
const float HR = 8000.0;
const float HM = 1200.0;
const vec3 BR = vec3(5.802e-6, 13.558e-6, 33.1e-6);
const float BM = 3.996e-6;
const vec3 BO = vec3(0.650e-6, 1.881e-6, 0.085e-6);

vec2 raySphere(vec3 ro, vec3 rd, float rad) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - rad * rad;
  float d = b * b - c;
  if (d < 0.0) return vec2(1e9, -1e9);
  d = sqrt(d);
  return vec2(-b - d, -b + d);
}

void main() {
  float az = (vUv.x - 0.5) * 2.0 * PI;
  float el = (vUv.y - 0.5) * PI;
  vec3 rd = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  vec3 ro = vec3(0.0, RE + uCamAlt, 0.0);
  vec2 tA = raySphere(ro, rd, RA);
  vec2 tG = raySphere(ro, rd, RE);
  bool hitGround = tG.x > 0.0;
  float tMax = hitGround ? tG.x : tA.y;

  const int STEPS = 28;
  const int LSTEPS = 6;
  float dt = tMax / float(STEPS);
  float mu = dot(rd, uSunDir);
  float phaseR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  float g = 0.80;
  float phaseM = 3.0 / (8.0 * PI) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));

  float odR = 0.0;
  float odM = 0.0;
  float odO = 0.0;
  vec3 sumR = vec3(0.0);
  vec3 sumM = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + 0.5) * dt;
    vec3 p = ro + rd * t;
    float h = length(p) - RE;
    float dR = exp(-h / HR) * dt;
    float dM = exp(-h / HM) * dt;
    float dO = max(0.0, 1.0 - abs(h - 25000.0) / 15000.0) * dt;
    odR += dR;
    odM += dM;
    odO += dO;

    vec2 tl = raySphere(p, uSunDir, RA);
    float dtl = tl.y / float(LSTEPS);
    float lR = 0.0;
    float lM = 0.0;
    float lO = 0.0;
    bool shadowed = false;
    for (int j = 0; j < LSTEPS; j++) {
      vec3 lp = p + uSunDir * ((float(j) + 0.5) * dtl);
      float lh = length(lp) - RE;
      if (lh < 0.0) { shadowed = true; break; }
      lR += exp(-lh / HR) * dtl;
      lM += exp(-lh / HM) * dtl;
      lO += max(0.0, 1.0 - abs(lh - 25000.0) / 15000.0) * dtl;
    }
    if (!shadowed) {
      vec3 tau = BR * uRayleigh * (odR + lR) + BM * 1.1 * uTurbidity * (odM + lM) + BO * uOzone * (odO + lO);
      vec3 att = exp(-tau);
      sumR += dR * att;
      sumM += dM * att;
    }
  }
  vec3 col = uSunIntensity * (sumR * BR * uRayleigh * phaseR + sumM * BM * uTurbidity * phaseM);

  if (hitGround) {
    vec3 p = ro + rd * tMax;
    vec3 n = normalize(p);
    float ndl = max(dot(n, uSunDir), 0.0);
    vec3 att = exp(-(BR * uRayleigh * odR + BM * 1.1 * uTurbidity * odM + BO * uOzone * odO));
    col += att * uSunIntensity * 0.07 * ndl * vec3(0.09, 0.15, 0.22);
  }

  #ifdef SKY_ENCODED
    col = sqrt(clamp(col / 16.0, 0.0, 1.0));
  #endif
  gl_FragColor = vec4(col, 1.0);
}
`;

const IRR_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${SKY_GLSL}
void main() {
  vec3 irr = vec3(0.0);
  float ySign = vUv.x < 0.5 ? 1.0 : -1.0;
  const int N = 96;
  for (int i = 0; i < N; i++) {
    float fi = float(i) + 0.5;
    float cosT = sqrt(1.0 - fi / float(N));
    float sinT = sqrt(1.0 - cosT * cosT);
    float phi = fi * 2.39996323;
    vec3 d = vec3(cos(phi) * sinT, ySign * cosT, sin(phi) * sinT);
    irr += skyLookup(d);
  }
  irr /= float(N);
  #ifdef SKY_ENCODED
    irr = sqrt(clamp(irr / 16.0, 0.0, 1.0));
  #endif
  gl_FragColor = vec4(irr, 1.0);
}
`;

export function sunDirection(p: AtmosphereParams): THREE.Vector3 {
  const el = (p.sunElevationDeg * Math.PI) / 180;
  const az = (p.sunAzimuthDeg * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

/** Sun colour (E0 * transmittance / PI) at the given camera altitude, matching the bake model. */
export function computeSunColor(p: AtmosphereParams, sunDir: THREE.Vector3): THREE.Color {
  const RE = 6360e3;
  const RA = 6420e3;
  const oy = RE + p.bakeAltitude;
  const b = oy * sunDir.y;
  const c = oy * oy - RA * RA;
  const tMax = -b + Math.sqrt(b * b - c);
  const steps = 28;
  const dt = tMax / steps;
  let oR = 0;
  let oM = 0;
  let oO = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * dt;
    const px = sunDir.x * t;
    const py = oy + sunDir.y * t;
    const pz = sunDir.z * t;
    const h = Math.hypot(px, py, pz) - RE;
    oR += Math.exp(-h / 8000) * dt;
    oM += Math.exp(-h / 1200) * dt;
    oO += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * dt;
  }
  const scale = p.sunIntensity / Math.PI;
  const tr = Math.exp(-(5.802e-6 * p.rayleigh * oR + 3.996e-6 * 1.1 * p.turbidity * oM + 0.65e-6 * p.ozone * oO));
  const tg = Math.exp(-(13.558e-6 * p.rayleigh * oR + 3.996e-6 * 1.1 * p.turbidity * oM + 1.881e-6 * p.ozone * oO));
  const tb = Math.exp(-(33.1e-6 * p.rayleigh * oR + 3.996e-6 * 1.1 * p.turbidity * oM + 0.085e-6 * p.ozone * oO));
  return new THREE.Color(tr * scale, tg * scale, tb * scale);
}

function makeDataTexture(data: Uint8Array, size: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNoiseTexture(size: number): THREE.DataTexture {
  const field = tileableFbm(size, 4, 6, 1337);
  const grad = tileableGradient(field, size);
  const fieldB = tileableFbm(size, 8, 5, 4242);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.max(0, Math.min(255, Math.round(field[i] * 255)));
    data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round((0.5 + grad[i * 2] * 7) * 255)));
    data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((0.5 + grad[i * 2 + 1] * 7) * 255)));
    data[i * 4 + 3] = Math.max(0, Math.min(255, Math.round(fieldB[i] * 255)));
  }
  return makeDataTexture(data, size);
}

function createWaveTexture(size: number): THREE.DataTexture {
  const field = tileableFbm(size, 6, 5, 9001);
  const grad = tileableGradient(field, size);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.max(0, Math.min(255, Math.round((0.5 + grad[i * 2] * 9) * 255)));
    data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round((0.5 + grad[i * 2 + 1] * 9) * 255)));
    data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(field[i] * 255)));
    data[i * 4 + 3] = 255;
  }
  return makeDataTexture(data, size);
}

export interface Atmosphere {
  uniforms: AtmosphereUniforms;
  hdr: boolean;
  apply: (mood: EnvironmentMood) => AtmosphereParams;
  currentParams: () => AtmosphereParams | null;
  dispose: () => void;
}

export function createAtmosphere(renderer: THREE.WebGLRenderer): Atmosphere {
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');

  const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  placeholder.needsUpdate = true;

  const uniforms: AtmosphereUniforms = {
    uSkyTex: { value: placeholder },
    uIrrTex: { value: placeholder },
    uSunDir: { value: new THREE.Vector3(0.5, 0.2, -0.8).normalize() },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uFogParams: { value: new THREE.Vector4(0.00012, 0.00055, 0, 0.97) },
    uFogTint: { value: new THREE.Color(1, 1, 1) },
    uTime: { value: 0 },
    uNoiseTex: { value: createNoiseTexture(256) },
    uWaveTex: { value: createWaveTexture(256) },
    uHeightTex: { value: placeholder },
    uHeightParams: { value: new THREE.Vector4(0, 0, 1 / 30000, 0) },
    uCloudShadow: { value: 0.4 },
    uCloudAlt: { value: 1200 },
    uSkyEncoded: { value: hdr ? 0 : 1 },
  };

  const defines: Record<string, string> = hdr ? {} : { SKY_ENCODED: '' };
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bakeMat = new THREE.ShaderMaterial({
    defines,
    uniforms: {
      uSunDir: { value: new THREE.Vector3() },
      uCamAlt: { value: 600 },
      uRayleigh: { value: 1 },
      uTurbidity: { value: 1 },
      uOzone: { value: 1 },
      uSunIntensity: { value: 20 },
    },
    vertexShader: BAKE_VERTEX,
    fragmentShader: BAKE_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const irrMat = new THREE.ShaderMaterial({
    defines,
    uniforms: { uSkyTex: uniforms.uSkyTex },
    vertexShader: BAKE_VERTEX,
    fragmentShader: IRR_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(quadGeo, bakeMat);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);

  const cache = new Map<EnvironmentMood, { sky: THREE.Texture; irr: THREE.Texture; sunColor: THREE.Color }>();
  let activeParams: AtmosphereParams | null = null;

  const bake = (mood: EnvironmentMood): { sky: THREE.Texture; irr: THREE.Texture; sunColor: THREE.Color } => {
    const p = ATMOSPHERE_PARAMS[mood];
    const sunDir = sunDirection(p);
    const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const skyRt = new THREE.WebGLRenderTarget(1024, 512, {
      type,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    });
    skyRt.texture.mapping = THREE.EquirectangularReflectionMapping;
    bakeMat.uniforms.uSunDir.value.copy(sunDir);
    bakeMat.uniforms.uCamAlt.value = p.bakeAltitude;
    bakeMat.uniforms.uRayleigh.value = p.rayleigh;
    bakeMat.uniforms.uTurbidity.value = p.turbidity;
    bakeMat.uniforms.uOzone.value = p.ozone;
    bakeMat.uniforms.uSunIntensity.value = p.sunIntensity;
    quad.material = bakeMat;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(skyRt);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(prevTarget);

    const irrRt = new THREE.WebGLRenderTarget(2, 1, {
      type,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    const prevSky = uniforms.uSkyTex.value;
    uniforms.uSkyTex.value = skyRt.texture;
    quad.material = irrMat;
    renderer.setRenderTarget(irrRt);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(prevTarget);
    uniforms.uSkyTex.value = prevSky;

    return { sky: skyRt.texture, irr: irrRt.texture, sunColor: computeSunColor(p, sunDir) };
  };

  const apply = (mood: EnvironmentMood): AtmosphereParams => {
    const p = ATMOSPHERE_PARAMS[mood];
    let entry = cache.get(mood);
    if (!entry) {
      entry = bake(mood);
      cache.set(mood, entry);
    }
    uniforms.uSkyTex.value = entry.sky;
    uniforms.uIrrTex.value = entry.irr;
    uniforms.uSunDir.value.copy(sunDirection(p));
    uniforms.uSunColor.value.copy(entry.sunColor);
    uniforms.uFogParams.value.set(p.fogDensity, p.fogHeightFalloff, p.fogBaseAltitude, p.fogMax);
    uniforms.uFogTint.value.setHex(p.fogTint);
    uniforms.uCloudShadow.value = p.cloudShadow;
    uniforms.uCloudAlt.value = p.cloudAltitude;
    renderer.toneMappingExposure = p.exposure;
    activeParams = p;
    return p;
  };

  const dispose = (): void => {
    cache.forEach((entry) => {
      (entry.sky as THREE.Texture & { dispose?: () => void }).dispose?.();
      (entry.irr as THREE.Texture & { dispose?: () => void }).dispose?.();
    });
    cache.clear();
    uniforms.uNoiseTex.value.dispose();
    uniforms.uWaveTex.value.dispose();
    uniforms.uHeightTex.value.dispose();
    quadGeo.dispose();
    bakeMat.dispose();
    irrMat.dispose();
  };

  return { uniforms, hdr, apply, currentParams: () => activeParams, dispose };
}

/** Sky dome rendered at the far plane, following the camera. */
export function createSkyDome(uniforms: AtmosphereUniforms, hdr: boolean): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    defines: hdr ? {} : { SKY_ENCODED: '' },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSkyTex: uniforms.uSkyTex,
      uSunDir: uniforms.uSunDir,
      uSunDiskColor: { value: new THREE.Color(40, 40, 40) },
      uStars: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSunDiskColor;
      uniform float uStars;
      varying vec3 vDir;
      ${SKY_GLSL}
      float hash13(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = skyLookup(d);
        float mu = dot(d, uSunDir);
        col += uSunDiskColor * (smoothstep(0.99990, 0.99997, mu) + 0.0007 * pow(max(mu, 0.0), 1400.0));
        if (uStars > 0.0) {
          vec3 sp = d * 190.0;
          vec3 ip = floor(sp);
          vec3 fp = fract(sp) - 0.5;
          float h = hash13(ip);
          float star = step(0.9972, h) * smoothstep(0.45, 0.05, length(fp));
          col += vec3(0.85, 0.92, 1.0) * star * uStars * smoothstep(0.0, 0.3, d.y) * (0.5 + 2.2 * fract(h * 91.7));
        }
        gl_FragColor = vec4(col, 1.0);
        ${OUTPUT_GLSL}
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}

const FOG_PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vAerialWorldPos;
#endif
`;

const FOG_VERTEX = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vec4 aerialWP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    aerialWP = instanceMatrix * aerialWP;
  #endif
  vAerialWorldPos = ( modelMatrix * aerialWP ).xyz;
#endif
`;

const FOG_PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  varying vec3 vAerialWorldPos;
  ${SKY_GLSL}
  ${AERIAL_GLSL}
#endif
`;

const FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = aerialApply( gl_FragColor.rgb, vAerialWorldPos, cameraPosition );
#endif
`;

/**
 * Replaces three's built-in fog on a standard material with the shared aerial perspective so
 * jets, enemies and structures fade into the same sky-coloured haze as the terrain and ocean.
 */
export function patchAerialMaterial<T extends THREE.Material>(material: T, uniforms: AtmosphereUniforms): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyTex = uniforms.uSkyTex;
    shader.uniforms.uFogParams = uniforms.uFogParams;
    shader.uniforms.uFogTint = uniforms.uFogTint;
    shader.vertexShader = shader.vertexShader
      .replace('#include <fog_pars_vertex>', FOG_PARS_VERTEX)
      .replace('#include <fog_vertex>', FOG_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <fog_pars_fragment>', FOG_PARS_FRAGMENT)
      .replace('#include <fog_fragment>', FOG_FRAGMENT);
  };
  material.customProgramCacheKey = () => 'aerial-perspective-v1';
  return material;
}

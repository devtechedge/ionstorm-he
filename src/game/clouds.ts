import * as THREE from 'three';
import { AERIAL_GLSL, OUTPUT_GLSL, SKY_GLSL, type AtmosphereUniforms } from './atmosphere';
import { fbm } from './terrain';
import { createSeededRng } from './rng';

export interface CloudField {
  mesh: THREE.Mesh;
  update: (camera: THREE.Camera) => void;
  dispose: () => void;
}

/**
 * 2x2 atlas of lumpy cumulus puffs: RGB = tangent-space normal of the puff height field,
 * A = density. Generated on the CPU so the shading carries real billow detail.
 */
function createPuffAtlas(rng: () => number): THREE.DataTexture {
  const cell = 256;
  const size = cell * 2;
  const density = new Float32Array(size * size);

  for (let c = 0; c < 4; c++) {
    const ox = (c % 2) * cell;
    const oy = Math.floor(c / 2) * cell;
    const lobes: Array<{ x: number; y: number; r: number }> = [];
    const lobeCount = 6 + Math.floor(rng() * 3);
    for (let k = 0; k < lobeCount; k++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * 0.5;
      lobes.push({
        x: Math.cos(a) * d * 1.15,
        y: Math.sin(a) * d * 0.7 - 0.06,
        r: 0.3 + rng() * 0.26,
      });
    }
    const seed = 400 + c * 37;
    for (let y = 0; y < cell; y++) {
      const v = (y / (cell - 1)) * 2 - 1;
      for (let x = 0; x < cell; x++) {
        const u = (x / (cell - 1)) * 2 - 1;
        let m = 0;
        for (let k = 0; k < lobes.length; k++) {
          const l = lobes[k];
          const d = Math.hypot(u - l.x, (v - l.y) * 1.2) / l.r;
          const val = 1 - Math.min(1, Math.max(0, (d - 0.45) / 0.55));
          if (val > m) m = val;
        }
        const border = 1 - Math.min(1, Math.max(0, (Math.max(Math.abs(u), Math.abs(v)) - 0.8) / 0.18));
        const n = fbm(u * 3.4 + seed, v * 3.4 - seed, seed, 4);
        const a = m * m * (3 - 2 * m) * border * Math.min(1, Math.max(0, (n * 1.15 + m * 0.55 - 0.42) / 0.5));
        density[(oy + y) * size + ox + x] = a;
      }
    }
  }

  // Smooth the height field so the derived normals describe billows rather than pixels
  const blur = (src: Float32Array): Float32Array => {
    const out = new Float32Array(src.length);
    const r = 4;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        let cnt = 0;
        for (let dy = -r; dy <= r; dy += 2) {
          const yy = Math.min(size - 1, Math.max(0, y + dy));
          for (let dx = -r; dx <= r; dx += 2) {
            const xx = Math.min(size - 1, Math.max(0, x + dx));
            sum += src[yy * size + xx];
            cnt++;
          }
        }
        out[y * size + x] = sum / cnt;
      }
    }
    return out;
  };
  const height = blur(blur(density));

  const data = new Uint8Array(size * size * 4);
  const strength = 14;
  for (let y = 0; y < size; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(size - 1, y + 1);
    for (let x = 0; x < size; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(size - 1, x + 1);
      const hx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const hy = (height[yp * size + x] - height[ym * size + x]) * strength;
      // Texture v runs upward while image rows run downward, so flip the y gradient
      const nx = -hx;
      const ny = hy;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      data[i + 3] = Math.round(Math.min(1, density[y * size + x]) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const CLOUD_VERTEX = /* glsl */ `
attribute vec3 aCenter;
attribute vec2 aCorner;
attribute vec2 aSize;
attribute float aRot;
attribute float aAtlas;
attribute float aLight;
attribute float aHeight;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vRight;
varying vec3 vUp;
varying vec3 vToCam;
varying float vLight;
varying float vFade;
varying float vSeed;
varying float vHeight;
void main() {
  float c = cos(aRot);
  float s = sin(aRot);
  vec2 corner = vec2(aCorner.x * c - aCorner.y * s, aCorner.x * s + aCorner.y * c);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = aCenter + right * corner.x * aSize.x + up * corner.y * aSize.y;
  vWorldPos = wp;
  vRight = right;
  vUp = up;
  vToCam = normalize(cameraPosition - aCenter);
  vec2 cell = vec2(mod(aAtlas, 2.0), floor(aAtlas / 2.0));
  vUv = (cell + aCorner * 0.5 + 0.5) * 0.5;
  vLight = aLight;
  vHeight = aHeight;
  vSeed = aRot * 3.7;
  float dist = length(aCenter - cameraPosition);
  vFade = smoothstep(70.0, 320.0, dist) * (1.0 - smoothstep(10500.0, 12500.0, dist));
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const CLOUD_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform sampler2D uNoiseTex;
uniform sampler2D uIrrTex;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uOpacity;
uniform float uCloudAlbedo;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vRight;
varying vec3 vUp;
varying vec3 vToCam;
varying float vLight;
varying float vFade;
varying float vSeed;
varying float vHeight;
${SKY_GLSL}
${AERIAL_GLSL}
void main() {
  vec4 t = texture2D(uAtlas, vUv);
  // Noise erosion breaks the sprite outline into wispy edges
  float er = texture2D(uNoiseTex, vUv * 2.6 + vSeed).r * 0.62 + texture2D(uNoiseTex, vUv * 7.3 - vSeed).a * 0.38;
  float density = smoothstep(0.08, 0.6, t.a * (0.56 + 0.9 * er));
  float a = density * vFade * uOpacity;
  if (a < 0.004) discard;
  vec3 tn = t.rgb * 2.0 - 1.0;
  vec3 N = normalize(vRight * tn.x + vUp * tn.y + vToCam * tn.z);
  float wrap = dot(N, uSunDir) * 0.5 + 0.5;
  // Sun wrap + position within the cluster + height (darker bases, brighter crowns)
  float lightF = clamp(wrap * 0.6 + vLight * 0.34 + vHeight * 0.26 - 0.12, 0.0, 1.0);
  lightF = smoothstep(0.06, 0.94, lightF);
  vec3 amb = texture2D(uIrrTex, vec2(0.25, 0.5)).rgb;
  // Soft-saturating sun term keeps the lit side from clipping to flat white
  vec3 sunLit = (1.0 - exp(-uSunColor * lightF * 0.55)) * 2.2;
  vec3 col = uCloudAlbedo * (sunLit + amb * (0.55 + 0.45 * vHeight));
  vec3 V = normalize(vWorldPos - cameraPosition);
  float fs = pow(max(dot(V, uSunDir), 0.0), 8.0);
  col += (1.0 - exp(-uSunColor * 0.12)) * 2.0 * fs * (1.0 - density * 0.7);
  col = aerialApply(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, a);
  ${OUTPUT_GLSL}
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
}
`;

/**
 * Camera-facing, depth-sorted cloud puffs with normal-mapped billow shading, per-puff cluster
 * shading, edge erosion and silver lining. Replaces the old faceted cloud meshes.
 */
export function buildCloudField(opts: {
  seed: number;
  cover: number;
  altitude: number;
  albedo: number;
  uniforms: AtmosphereUniforms;
  hdr: boolean;
  opacity?: number;
}): CloudField {
  const rng = createSeededRng(opts.seed ^ 0xc10d5);
  const centers: number[] = [];
  const sizes: number[] = [];
  const rots: number[] = [];
  const atlases: number[] = [];
  const lights: number[] = [];
  const heights: number[] = [];

  const clusterCount = Math.round(16 + opts.cover * 44);
  for (let c = 0; c < clusterCount; c++) {
    const ang = rng() * Math.PI * 2;
    const dist = c < 7 ? 1100 + rng() * 1900 : 2600 + rng() * 7200;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist - 600;
    const size = (c < 7 ? 150 : 220) + rng() * (c < 7 ? 260 : 460);
    const baseY = opts.altitude + (rng() - 0.35) * 380;
    const puffs = 14 + Math.floor(rng() * 12);
    const tall = rng() < 0.25 ? 1.5 : 1.0;
    for (let p = 0; p < puffs; p++) {
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * size * 0.95;
      const px = cx + Math.cos(a) * rr;
      const pz = cz + Math.sin(a) * rr;
      const core = 1 - rr / size;
      const lift = (rng() * 0.5 + core * 0.25) * tall;
      const py = baseY + lift * size * 0.55;
      const ps = size * (0.44 + rng() * 0.34) * (0.72 + 0.28 * core);
      heights.push(Math.min(1, Math.max(0, lift * 1.45)));
      centers.push(px, py, pz);
      sizes.push(ps, ps * (0.62 + rng() * 0.2));
      rots.push((rng() - 0.5) * 0.9);
      atlases.push(Math.floor(rng() * 4));
      // Cluster-level shading: where this puff sits relative to the sun (0 = far side, 1 = sun side)
      const ox = (px - cx) / size;
      const oy = (py - (baseY + size * 0.22)) / size;
      const oz = (pz - cz) / size;
      const ol = Math.hypot(ox, oy, oz) || 1;
      const sd = opts.uniforms.uSunDir.value;
      const d = (ox * sd.x + oy * sd.y * 1.4 + oz * sd.z) / ol;
      lights.push(Math.min(1, Math.max(0, d * 0.5 + 0.55)));
    }
  }

  const count = rots.length;
  const centerArr = new Float32Array(centers);
  const sizeArr = new Float32Array(sizes);
  const rotArr = new Float32Array(rots);
  const atlasArr = new Float32Array(atlases);
  const lightArr = new Float32Array(lights);
  const heightArr = new Float32Array(heights);
  const order: number[] = Array.from({ length: count }, (_, i) => i);
  const keys = new Float32Array(count);

  const corners = new Float32Array(count * 8);
  const indices = new Uint32Array(count * 6);
  for (let i = 0; i < count; i++) {
    corners.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }

  const geo = new THREE.BufferGeometry();
  const aCenter = new THREE.BufferAttribute(new Float32Array(count * 12), 3);
  const aSize = new THREE.BufferAttribute(new Float32Array(count * 8), 2);
  const aRot = new THREE.BufferAttribute(new Float32Array(count * 4), 1);
  const aAtlas = new THREE.BufferAttribute(new Float32Array(count * 4), 1);
  const aLight = new THREE.BufferAttribute(new Float32Array(count * 4), 1);
  const aHeight = new THREE.BufferAttribute(new Float32Array(count * 4), 1);
  for (const attr of [aCenter, aSize, aRot, aAtlas, aLight, aHeight]) attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aCenter', aCenter);
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geo.setAttribute('aSize', aSize);
  geo.setAttribute('aRot', aRot);
  geo.setAttribute('aAtlas', aAtlas);
  geo.setAttribute('aLight', aLight);
  geo.setAttribute('aHeight', aHeight);
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const atlas = createPuffAtlas(rng);
  const material = new THREE.ShaderMaterial({
    defines: opts.hdr ? {} : { SKY_ENCODED: '' },
    uniforms: {
      uAtlas: { value: atlas },
      uNoiseTex: opts.uniforms.uNoiseTex,
      uIrrTex: opts.uniforms.uIrrTex,
      uSkyTex: opts.uniforms.uSkyTex,
      uSunDir: opts.uniforms.uSunDir,
      uSunColor: opts.uniforms.uSunColor,
      uFogParams: opts.uniforms.uFogParams,
      uFogTint: opts.uniforms.uFogTint,
      uOpacity: { value: opts.opacity ?? 0.88 },
      uCloudAlbedo: { value: opts.albedo },
    },
    vertexShader: CLOUD_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;

  const update = (camera: THREE.Camera): void => {
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    for (let i = 0; i < count; i++) {
      const dx = centerArr[i * 3] - cx;
      const dy = centerArr[i * 3 + 1] - cy;
      const dz = centerArr[i * 3 + 2] - cz;
      keys[i] = dx * dx + dy * dy + dz * dz;
    }
    order.sort((a, b) => keys[b] - keys[a]);
    const cBuf = aCenter.array as Float32Array;
    const sBuf = aSize.array as Float32Array;
    const rBuf = aRot.array as Float32Array;
    const atBuf = aAtlas.array as Float32Array;
    const lBuf = aLight.array as Float32Array;
    const hBuf = aHeight.array as Float32Array;
    for (let k = 0; k < count; k++) {
      const i = order[k];
      const x = centerArr[i * 3];
      const y = centerArr[i * 3 + 1];
      const z = centerArr[i * 3 + 2];
      const sw = sizeArr[i * 2];
      const sh = sizeArr[i * 2 + 1];
      const r = rotArr[i];
      const at = atlasArr[i];
      const l = lightArr[i];
      const hf = heightArr[i];
      for (let v = 0; v < 4; v++) {
        const o = k * 4 + v;
        cBuf[o * 3] = x;
        cBuf[o * 3 + 1] = y;
        cBuf[o * 3 + 2] = z;
        sBuf[o * 2] = sw;
        sBuf[o * 2 + 1] = sh;
        rBuf[o] = r;
        atBuf[o] = at;
        lBuf[o] = l;
        hBuf[o] = hf;
      }
    }
    aCenter.needsUpdate = true;
    aSize.needsUpdate = true;
    aRot.needsUpdate = true;
    aAtlas.needsUpdate = true;
    aLight.needsUpdate = true;
    aHeight.needsUpdate = true;
  };

  return {
    mesh,
    update,
    dispose: () => {
      geo.dispose();
      material.dispose();
      atlas.dispose();
    },
  };
}

/** High wispy cirrus sheet far above the combat altitude. */
export function buildCirrusLayer(uniforms: AtmosphereUniforms, hdr: boolean, opacity: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(64000, 64000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    defines: hdr ? {} : { SKY_ENCODED: '' },
    uniforms: {
      uNoiseTex: uniforms.uNoiseTex,
      uIrrTex: uniforms.uIrrTex,
      uSkyTex: uniforms.uSkyTex,
      uSunDir: uniforms.uSunDir,
      uSunColor: uniforms.uSunColor,
      uFogParams: uniforms.uFogParams,
      uFogTint: uniforms.uFogTint,
      uTime: uniforms.uTime,
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoiseTex;
      uniform sampler2D uIrrTex;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vWorldPos;
      ${SKY_GLSL}
      ${AERIAL_GLSL}
      void main() {
        vec2 p = vWorldPos.xz;
        vec2 q = vec2(p.x * 0.8 + p.y * 0.6, -p.x * 0.6 + p.y * 0.8);
        float n = texture2D(uNoiseTex, q * vec2(0.000034, 0.00011) + uTime * vec2(0.0004, 0.0001)).r;
        float n2 = texture2D(uNoiseTex, q * vec2(0.00009, 0.00031) - uTime * vec2(0.0002, 0.0001)).a;
        float wisp = smoothstep(0.5, 0.8, n * 0.74 + n2 * 0.4);
        float dist = length(vWorldPos.xz - cameraPosition.xz);
        float fade = 1.0 - smoothstep(12000.0, 26000.0, dist);
        vec3 amb = texture2D(uIrrTex, vec2(0.25, 0.5)).rgb;
        vec3 V = normalize(vWorldPos - cameraPosition);
        float fs = pow(max(dot(V, uSunDir), 0.0), 6.0);
        vec3 col = 0.85 * (uSunColor * (0.5 + 0.5 * fs) + amb);
        col = aerialApply(col, vWorldPos, cameraPosition);
        gl_FragColor = vec4(col, wisp * uOpacity * fade);
        ${OUTPUT_GLSL}
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return mesh;
}

import * as THREE from 'three';
import { AERIAL_GLSL, OUTPUT_GLSL, SKY_GLSL, type AtmosphereParams, type AtmosphereUniforms } from './atmosphere';
import { buildCirrusLayer, buildCloudField, type CloudField } from './clouds';
import { createSeededRng } from './rng';
import type { TerrainData } from './terrain';

export interface WorldBuild {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  ocean: THREE.Mesh;
  clouds: CloudField;
  update: (camera: THREE.Camera) => void;
  dispose: () => void;
}

function createHeightTexture(data: TerrainData, size: number): THREE.DataTexture {
  const arr = new Uint16Array(size * size);
  const spec = data.spec;
  const half = spec.halfExtent;
  for (let j = 0; j < size; j++) {
    const z = spec.centerZ - half + ((j + 0.5) / size) * 2 * half;
    for (let i = 0; i < size; i++) {
      const x = spec.centerX - half + ((i + 0.5) / size) * 2 * half;
      arr[j * size + i] = THREE.DataUtils.toHalfFloat(data.sampleHeight(x, z));
    }
  }
  const tex = new THREE.DataTexture(arr, size, size, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildTerrainGeometry(data: TerrainData, sunDir: THREE.Vector3): THREE.BufferGeometry {
  const n = data.n;
  const positions = new Float32Array(n * n * 3);
  const normals = new Float32Array(n * n * 3);
  const sunVis = new Float32Array(n * n);
  const ao = new Float32Array(n * n);
  const sea = data.spec.seaLevel;

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      positions[k * 3] = data.xs[i];
      positions[k * 3 + 1] = data.heights[k];
      positions[k * 3 + 2] = data.zs[j];
    }
  }

  const sunHoriz = Math.max(1e-4, Math.hypot(sunDir.x, sunDir.z));
  const sx = sunDir.x / sunHoriz;
  const sz = sunDir.z / sunHoriz;
  const tanEl = sunDir.y / sunHoriz;

  for (let j = 0; j < n; j++) {
    const jD = Math.max(0, j - 1);
    const jU = Math.min(n - 1, j + 1);
    const dz = data.zs[jU] - data.zs[jD];
    for (let i = 0; i < n; i++) {
      const iL = Math.max(0, i - 1);
      const iR = Math.min(n - 1, i + 1);
      const dx = data.xs[iR] - data.xs[iL];
      const k = j * n + i;
      const h = data.heights[k];
      const hx = (data.heights[j * n + iR] - data.heights[j * n + iL]) / dx;
      const hz = (data.heights[jU * n + i] - data.heights[jD * n + i]) / dz;
      const inv = 1 / Math.hypot(hx, 1, hz);
      normals[k * 3] = -hx * inv;
      normals[k * 3 + 1] = inv;
      normals[k * 3 + 2] = -hz * inv;

      // Cavity ambient occlusion from a wide neighbourhood average
      const w = 3;
      const iA = Math.max(0, i - w);
      const iB = Math.min(n - 1, i + w);
      const jA = Math.max(0, j - w);
      const jB = Math.min(n - 1, j + w);
      const avg =
        (data.heights[j * n + iA] + data.heights[j * n + iB] + data.heights[jA * n + i] + data.heights[jB * n + i]) / 4;
      ao[k] = Math.min(1, Math.max(0.5, 1 - (avg - h) / 70));

      // Baked soft sun shadow: march the height field toward the sun
      let vis = 1;
      if (h > sea - 2) {
        let t = 45;
        const x = data.xs[i];
        const z = data.zs[j];
        for (let s = 0; s < 24; s++) {
          const th = data.sampleHeight(x + sx * t, z + sz * t);
          const soft = (h + 1.5 + tanEl * t - th) / (0.035 * t + 4);
          if (soft < vis) {
            vis = soft;
            if (vis <= 0) {
              vis = 0;
              break;
            }
          }
          t = Math.min(t * 1.3, 9000);
        }
      }
      sunVis[k] = vis;
    }
  }

  const indices = new Uint32Array((n - 1) * (n - 1) * 6);
  let o = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices[o++] = a;
      indices[o++] = c;
      indices[o++] = b;
      indices[o++] = b;
      indices[o++] = c;
      indices[o++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('aSunVis', new THREE.BufferAttribute(sunVis, 1));
  geo.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

const TERRAIN_VERTEX = /* glsl */ `
attribute float aSunVis;
attribute float aAO;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vSunVis;
varying float vAO;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normal;
  vSunVis = aSunVis;
  vAO = aAO;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const TERRAIN_FRAGMENT = /* glsl */ `
uniform sampler2D uNoiseTex;
uniform sampler2D uIrrTex;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uCloudShadow;
uniform float uCloudAlt;
uniform float uSeaLevel;
uniform float uSnowLine;
uniform vec3 uSand;
uniform vec3 uGrassA;
uniform vec3 uGrassB;
uniform vec3 uRockA;
uniform vec3 uRockB;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vSunVis;
varying float vAO;
${SKY_GLSL}
${AERIAL_GLSL}
void main() {
  vec3 N = normalize(vNormal);
  float dist = length(cameraPosition - vWorldPos);
  float h = vWorldPos.y - uSeaLevel;

  vec4 n1 = texture2D(uNoiseTex, vWorldPos.xz * 0.013);
  vec4 n2 = texture2D(uNoiseTex, vWorldPos.xz * 0.0031);
  vec4 n3 = texture2D(uNoiseTex, vWorldPos.xz * 0.00047);
  // Three detail scales with their own distance fades so far mountains stay rugged
  float fFine = 1.0 / (1.0 + dist * 0.004);
  float fMid = 1.0 / (1.0 + dist * 0.0008);
  float fLarge = 1.0 / (1.0 + dist * 0.00015);
  vec2 gFine = (n1.gb - 0.5) * 2.0 * fFine * 0.5;
  vec2 gMid = (n2.gb - 0.5) * 2.0 * fMid * 0.9;
  vec2 gLarge = (n3.gb - 0.5) * 2.0 * fLarge * 1.5;
  vec2 g = gFine + gMid + gLarge;
  vec3 dN = normalize(N + vec3(g.x, 0.0, g.y));
  float slope = 1.0 - dN.y;
  float largeVar = n2.r * 0.6 + n3.r * 0.4;
  float fine = n1.r;

  float rockW = smoothstep(0.16, 0.36, slope + (fine - 0.5) * 0.12);
  float sandW = 1.0 - smoothstep(1.5, 8.0, h + (fine - 0.5) * 4.0);
  float snowW = smoothstep(uSnowLine - 70.0, uSnowLine + 90.0, h + (largeVar - 0.5) * 160.0)
    * (1.0 - smoothstep(0.42, 0.72, slope));

  vec3 grass = mix(uGrassA, uGrassB, smoothstep(0.3, 0.7, largeVar)) * (0.78 + 0.44 * fine);
  // Darker forest patches on the lower gentle slopes
  float forest = smoothstep(0.44, 0.6, n3.a) * smoothstep(6.0, 40.0, h) * (1.0 - smoothstep(480.0, 700.0, h));
  grass = mix(grass, grass * vec3(0.42, 0.56, 0.4), forest * 0.82);
  // Sedimentary strata bands break up the rock faces
  float strata = 0.84 + 0.3 * sin(h * 0.085 + n3.r * 9.0 + n2.r * 3.0);
  vec3 rock = mix(uRockA, uRockB, smoothstep(0.25, 0.75, fine * 0.6 + largeVar * 0.4)) * strata;
  vec3 albedo = mix(grass, rock, rockW);
  albedo = mix(albedo, uSand * (0.85 + 0.3 * fine), sandW);
  albedo = mix(albedo, vec3(0.9, 0.93, 0.97), snowW);
  albedo *= mix(0.55, 1.0, smoothstep(0.1, 2.2, h));

  float ndl = max(dot(dN, uSunDir), 0.0);
  vec3 irrUp = texture2D(uIrrTex, vec2(0.25, 0.5)).rgb;
  vec3 irrDown = texture2D(uIrrTex, vec2(0.75, 0.5)).rgb;
  vec3 ambient = mix(irrDown, irrUp, dN.y * 0.5 + 0.5) * vAO;

  vec2 cp = vWorldPos.xz + uSunDir.xz * ((uCloudAlt - vWorldPos.y) / max(uSunDir.y, 0.06));
  float cs = texture2D(uNoiseTex, cp * 0.00042 + vec2(uTime * 0.0031, uTime * 0.0017)).r;
  float cloudShadow = 1.0 - uCloudShadow * smoothstep(0.5, 0.7, cs);

  vec3 col = albedo * (uSunColor * ndl * vSunVis * cloudShadow + ambient);
  col = aerialApply(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
  ${OUTPUT_GLSL}
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
}
`;

const OCEAN_VERTEX = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/**
 * GLSL for a 22-component directional swell: wavelengths step down geometrically so every
 * distance band keeps several crossing wave trains (no regular grid) and nothing tiles.
 */
function buildSwellGLSL(): string {
  const rng = createSeededRng(0x5ea51);
  let lambda = 210;
  let lines = '';
  for (let i = 0; i < 22; i++) {
    const ang = 0.35 + (rng() - 0.5) * 2.7;
    const steep = 0.034 + rng() * 0.036;
    const amp = steep / ((2 * Math.PI) / lambda);
    lines +=
      `  w = swell(pw, vec2(${Math.cos(ang).toFixed(4)}, ${Math.sin(ang).toFixed(4)}), ${lambda.toFixed(1)}, ` +
      `${steep.toFixed(4)}, dist); g += w.xy; lost += w.z; hSum += w.w; hAmp += ${amp.toFixed(3)};\n`;
    lambda *= 0.82;
  }
  return lines;
}

const OCEAN_FRAGMENT = /* glsl */ `
uniform sampler2D uWaveTex;
uniform sampler2D uNoiseTex;
uniform sampler2D uIrrTex;
uniform sampler2D uHeightTex;
uniform vec4 uHeightParams;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uWaveAmp;
uniform float uWhitecap;
uniform float uCloudShadow;
uniform float uCloudAlt;
uniform vec3 uWaterDeep;
uniform vec3 uWaterShallow;
varying vec3 vWorldPos;
${SKY_GLSL}
${AERIAL_GLSL}
vec2 waveLayer(vec2 p, float scale, float c, float s, vec2 drift, float amp) {
  vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  vec2 gq = (texture2D(uWaveTex, q * scale + drift).rg - 0.5) * amp;
  return vec2(gq.x * c + gq.y * s, -gq.x * s + gq.y * c);
}
// Analytic directional swell: never tiles, and each wavelength fades out before it can alias.
vec4 swell(vec2 p, vec2 dir, float lambda, float steep, float dist) {
  float k = 6.2831853 / lambda;
  float ph = dot(p, dir) * k - uTime * sqrt(9.81 * k) * 0.55;
  float fade = 1.0 - smoothstep(lambda * 30.0, lambda * 95.0, dist);
  return vec4(
    dir * (steep * cos(ph) * fade),
    steep * steep * 0.5 * (1.0 - fade * fade),
    (steep / k) * sin(ph) * fade
  );
}
void main() {
  vec3 toCam = cameraPosition - vWorldPos;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  // Low-frequency warp bends the crests so the wave field never looks like a regular grid
  vec2 pw = vWorldPos.xz
    + (texture2D(uNoiseTex, vWorldPos.xz * 0.00037 + uTime * 0.0004).gb - 0.5) * 150.0;

  vec2 g = vec2(0.0);
  float lost = 0.0;
  float hSum = 0.0;
  float hAmp = 0.0;
  vec4 w;
${buildSwellGLSL()}  // Fine wind ripples from the repeating detail texture (gone long before the tiling could show)
  float rippleFade = 1.0 - smoothstep(120.0, 900.0, dist);
  float midFade = 1.0 - smoothstep(300.0, 2600.0, dist);
  // Gust patches: a slow, large-scale mask varies the ripple strength so the detail layers
  // never read as a uniform repeating sheet
  float gust = 0.3 + 1.4 * texture2D(uNoiseTex, pw * 0.0009 + uTime * 0.0007).r;
  g += waveLayer(pw, 0.043, 0.9323, 0.3616, uTime * vec2(0.021, 0.013), 0.6 * rippleFade * gust);
  g += waveLayer(pw, 0.011, 0.4536, 0.8912, -uTime * vec2(0.0041, 0.0033), 0.5 * midFade * gust);
  g += waveLayer(pw, 0.0047, -0.7374, 0.6755, uTime * vec2(0.0019, 0.0013), 0.45 * midFade * gust);
  lost += 0.014 * (1.0 - rippleFade);

  float rough2 = lost * uWaveAmp * uWaveAmp * 1.3 + 0.0006;
  vec3 N = normalize(vec3(-g.x * uWaveAmp, 1.0, -g.y * uWaveAmp));

  vec2 cp = vWorldPos.xz + uSunDir.xz * ((uCloudAlt - vWorldPos.y) / max(uSunDir.y, 0.06));
  float cs = texture2D(uNoiseTex, cp * 0.00042 + vec2(uTime * 0.0031, uTime * 0.0017)).r;
  float cloudShadow = 1.0 - uCloudShadow * smoothstep(0.5, 0.7, cs);

  float cosV = max(dot(N, V), 0.0);
  float F = min(0.02 + 0.98 * pow(1.0 - cosV, 5.0), 0.86);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.02;
  R = normalize(R);
  vec3 refl = skyLookup(R);
  // Sub-pixel waves widen the reflection toward the sky above the horizon, and wave shadowing
  // (front faces reflecting darker water) keeps rough seas from turning into a bright sheet
  float roughMix = clamp(rough2 * 16.0, 0.0, 0.65);
  refl = mix(refl, skyLookup(normalize(vec3(R.x, R.y + 0.14, R.z))), roughMix);
  refl *= mix(1.0, 0.58, clamp(rough2 * 34.0, 0.0, 1.0));

  float mu = max(dot(R, uSunDir), 0.0);
  float gloss = clamp(1.0 / rough2, 40.0, 1400.0);
  vec3 spec = uSunColor * (pow(mu, gloss) * 3.2 + pow(mu, 42.0) * 0.4) * cloudShadow;

  float th = texture2D(uHeightTex, (vWorldPos.xz - uHeightParams.xy) * uHeightParams.z + 0.5).r;
  float depth = uHeightParams.w - th;
  float shallow = 1.0 - smoothstep(0.0, 34.0, depth);
  vec3 irrUp = texture2D(uIrrTex, vec2(0.25, 0.5)).rgb;
  vec3 body = mix(uWaterDeep, uWaterShallow, shallow)
    * (irrUp * 1.25 + uSunColor * max(uSunDir.y, 0.0) * 0.34 * cloudShadow);

  vec3 col = mix(body, refl, F) + spec;

  // Foam: shoreline surf plus whitecaps that ride the crests of the swell
  vec2 fp = vWorldPos.xz;
  float fn = texture2D(uNoiseTex, fp * 0.021 + uTime * 0.012).r
    * texture2D(uNoiseTex, vec2(fp.x * 0.6 - fp.y * 0.8, fp.x * 0.8 + fp.y * 0.6) * 0.0063 - uTime * 0.004).a;
  float foam = (1.0 - smoothstep(0.1, 1.8, depth + (fn - 0.25) * 3.0)) * step(0.0, depth);
  float crest = smoothstep(0.34, 0.62, hSum / max(hAmp, 0.001) * 0.5 + fn * 1.6) * uWhitecap;
  vec3 foamCol = vec3(0.92) * (irrUp + uSunColor * 0.45 * cloudShadow);
  col = mix(col, foamCol, clamp(foam * 0.85 + crest * 0.7, 0.0, 1.0));

  col = aerialApply(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
  ${OUTPUT_GLSL}
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
}
`;

export function buildWorld(
  data: TerrainData,
  uniforms: AtmosphereUniforms,
  params: AtmosphereParams,
  hdr: boolean
): WorldBuild {
  const group = new THREE.Group();
  const sunDir = uniforms.uSunDir.value;
  const seaLevel = data.spec.seaLevel;

  const heightTex = createHeightTexture(data, 1024);
  uniforms.uHeightTex.value = heightTex;
  uniforms.uHeightParams.value.set(
    data.spec.centerX,
    data.spec.centerZ,
    1 / (2 * data.spec.halfExtent),
    seaLevel
  );

  const terrainGeo = buildTerrainGeometry(data, sunDir);
  const terrainMat = new THREE.ShaderMaterial({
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
      uCloudShadow: uniforms.uCloudShadow,
      uCloudAlt: uniforms.uCloudAlt,
      uSeaLevel: { value: seaLevel },
      uSnowLine: { value: params.terrain.snowLine },
      uSand: { value: new THREE.Color(params.terrain.sand) },
      uGrassA: { value: new THREE.Color(params.terrain.grassA) },
      uGrassB: { value: new THREE.Color(params.terrain.grassB) },
      uRockA: { value: new THREE.Color(params.terrain.rockA) },
      uRockB: { value: new THREE.Color(params.terrain.rockB) },
    },
    vertexShader: TERRAIN_VERTEX,
    fragmentShader: TERRAIN_FRAGMENT,
    fog: false,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.frustumCulled = false;
  group.add(terrainMesh);

  const oceanGeo = new THREE.PlaneGeometry(70000, 70000, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.ShaderMaterial({
    defines: hdr ? {} : { SKY_ENCODED: '' },
    uniforms: {
      uWaveTex: uniforms.uWaveTex,
      uNoiseTex: uniforms.uNoiseTex,
      uIrrTex: uniforms.uIrrTex,
      uSkyTex: uniforms.uSkyTex,
      uHeightTex: uniforms.uHeightTex,
      uHeightParams: uniforms.uHeightParams,
      uSunDir: uniforms.uSunDir,
      uSunColor: uniforms.uSunColor,
      uFogParams: uniforms.uFogParams,
      uFogTint: uniforms.uFogTint,
      uTime: uniforms.uTime,
      uWaveAmp: { value: params.waveAmplitude },
      uWhitecap: { value: params.whitecap },
      uCloudShadow: uniforms.uCloudShadow,
      uCloudAlt: uniforms.uCloudAlt,
      uWaterDeep: { value: new THREE.Color(params.terrain.waterDeep) },
      uWaterShallow: { value: new THREE.Color(params.terrain.waterShallow) },
    },
    vertexShader: OCEAN_VERTEX,
    fragmentShader: OCEAN_FRAGMENT,
    fog: false,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.frustumCulled = false;
  ocean.position.y = seaLevel;
  group.add(ocean);

  const clouds = buildCloudField({
    seed: data.spec.seed,
    cover: params.cloudCover,
    altitude: params.cloudAltitude,
    albedo: params.cloudAlbedo,
    uniforms,
    hdr,
  });
  group.add(clouds.mesh);

  const cirrus = buildCirrusLayer(uniforms, hdr, 0.5);
  cirrus.position.y = seaLevel + 5200;
  group.add(cirrus);

  return {
    group,
    terrainMesh,
    ocean,
    clouds,
    update: (camera: THREE.Camera) => {
      ocean.position.set(camera.position.x, seaLevel, camera.position.z);
      cirrus.position.set(camera.position.x, seaLevel + 5200, camera.position.z);
      clouds.update(camera);
    },
    dispose: () => {
      terrainGeo.dispose();
      terrainMat.dispose();
      oceanGeo.dispose();
      oceanMat.dispose();
      clouds.dispose();
      cirrus.geometry.dispose();
      (cirrus.material as THREE.Material).dispose();
      heightTex.dispose();
    },
  };
}

import * as THREE from 'three';
import { clamp } from './flight';
import { createSeededRng } from './rng';
import type { MissionDef, MissionId } from './types';

export interface MoodPalette {
  zenith: number;
  mid: number;
  horizon: number;
  sunColor: number;
  sunDir: [number, number, number];
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  cloudTint: number;
  cloudShadow: number;
  cloudSeaColor: number;
  cloudSeaLit: number;
}

export const MOOD_PALETTES: Record<MissionDef['environmentMood'], MoodPalette> = {
  amber_dawn: {
    zenith: 0x091a36,
    mid: 0x1d4f82,
    horizon: 0xf09f54,
    sunColor: 0xffd796,
    sunDir: [0.55, 0.2, -0.81],
    fogColor: 0xc29172,
    fogDensity: 0.00023,
    hemiSky: 0x90c4f2,
    hemiGround: 0x70513c,
    cloudTint: 0xf7e6d2,
    cloudShadow: 0x5c6e8c,
    cloudSeaColor: 0x455873,
    cloudSeaLit: 0xe6be97,
  },
  cobalt_squall: {
    zenith: 0x061224,
    mid: 0x133054,
    horizon: 0x4c7399,
    sunColor: 0xcbe2fa,
    sunDir: [-0.45, 0.34, -0.82],
    fogColor: 0x2f4969,
    fogDensity: 0.00041,
    hemiSky: 0x6f9ed1,
    hemiGround: 0x1e2c3e,
    cloudTint: 0x9fb5cc,
    cloudShadow: 0x283a52,
    cloudSeaColor: 0x1d2d42,
    cloudSeaLit: 0x6e8dad,
  },
  ion_dusk: {
    zenith: 0x100b2d,
    mid: 0x2d2466,
    horizon: 0xc45e93,
    sunColor: 0xffb391,
    sunDir: [0.66, 0.17, -0.73],
    fogColor: 0x5c3e75,
    fogDensity: 0.00033,
    hemiSky: 0x9b86e0,
    hemiGround: 0x342445,
    cloudTint: 0xdec2e2,
    cloudShadow: 0x3b2c5e,
    cloudSeaColor: 0x2c2248,
    cloudSeaLit: 0xa26ea8,
  },
  black_zenith: {
    zenith: 0x040814,
    mid: 0x0f1d3d,
    horizon: 0x6b4582,
    sunColor: 0xffe4bd,
    sunDir: [-0.3, 0.21, -0.93],
    fogColor: 0x1e2545,
    fogDensity: 0.00021,
    hemiSky: 0x6c86cf,
    hemiGround: 0x1c1730,
    cloudTint: 0x9fa9c9,
    cloudShadow: 0x222947,
    cloudSeaColor: 0x151c36,
    cloudSeaLit: 0x5b6a94,
  },
};

export interface BuiltEnvironment {
  group: THREE.Group;
  cloudSea: THREE.Mesh;
  cloudSeaMat: THREE.ShaderMaterial;
  cloudMesh: THREE.InstancedMesh;
  animatedParts: THREE.Object3D[];
  baseFogDensity: number;
  dispose: () => void;
}

/**
 * Generates a sculpted convective cumulus geometry with flattened base shelf
 * and ridged multi-lobe billowing upper crowns (eliminates smooth sphere look).
 */
function createSculptedCloudGeo(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const s1 = seed * 1.37;
  const s2 = seed * 2.13;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Asymmetric multi-frequency billowing displacement
    const lobeA = Math.sin(v.x * 2.6 + s1) * Math.cos(v.z * 2.3 + s2);
    const lobeB = Math.cos(v.y * 3.1 + v.x * 1.8 - s1) * Math.sin(v.z * 3.4 + s2);
    const billow = 0.22 * lobeA + 0.14 * Math.abs(lobeB);
    const r = 1.0 + billow;
    v.multiplyScalar(r);
    // Flatten convective anvil underside sharply, puff upper crowns upward
    if (v.y < -0.15) {
      v.y = -0.15 + (v.y + 0.15) * 0.28;
    } else {
      v.y *= 1.18;
    }
    // Slight horizontal shelf spread near base
    const baseSpread = v.y < 0.1 ? 1.18 : 1.0;
    v.x *= baseSpread;
    v.z *= baseSpread;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a beam mesh cleanly bridging two exact world points with zero gap or overshoot.
 */
function createSpanBeam(
  start: THREE.Vector3,
  end: THREE.Vector3,
  thicknessX: number,
  thicknessY: number,
  material: THREE.Material
): THREE.Mesh {
  const mid = start.clone().lerp(end, 0.5);
  const len = start.distanceTo(end);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thicknessX, thicknessY, len), material);
  mesh.position.copy(mid);
  mesh.lookAt(end);
  return mesh;
}

/**
 * Builds a rolling GLSL FBM cloud-sea shader that shades sunlit crests vs deep valleys
 * and smoothly dissolves into the exact horizon fog color (never a flat white plane).
 */
function createCloudSeaMaterial(p: MoodPalette): THREE.ShaderMaterial {
  const sunDir = new THREE.Vector3(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(p.cloudSeaColor) },
      uLitColor: { value: new THREE.Color(p.cloudSeaLit) },
      uHorizonColor: { value: new THREE.Color(p.horizon) },
      uFogColor: { value: new THREE.Color(p.fogColor) },
      uSunColor: { value: new THREE.Color(p.sunColor) },
      uSunDir: { value: sunDir },
      uFogDensity: { value: p.fogDensity },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uBaseColor;
      uniform vec3 uLitColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFogColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uFogDensity;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 4; i++) {
          val += amp * noise(p);
          p = p * 2.04 + vec2(17.1, 31.7);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec2 uv = vWorldPos.xz * 0.00052 + vec2(uTime * 0.0045, uTime * 0.0022);
        float h = fbm(uv);
        float hSun = fbm(uv + normalize(uSunDir.xz) * 0.085);
        float billow = smoothstep(0.24, 0.84, h);
        // Directional cloud-top crest shading
        float sunSlope = clamp((h - hSun) * 3.4 + 0.52, 0.0, 1.0);
        vec3 col = mix(uBaseColor, uLitColor, billow * (0.45 + 0.55 * sunSlope));

        // Subtle warm forward scatter near sun azimuth
        vec3 viewVec = vWorldPos - cameraPosition;
        float dist = length(viewVec);
        vec3 viewDir = viewVec / max(dist, 0.001);
        float sunGlow = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 6.0);
        col += uSunColor * sunGlow * 0.24 * billow;

        // Smooth atmospheric horizon blend matching scene FogExp2
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity * 1.15, 2.0));
        vec3 distCol = mix(uFogColor, uHorizonColor, 0.28 + 0.25 * sunGlow);
        col = mix(col, distCol, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Generates genuinely distinct seeded aerial combat environments for each operation:
 * - OP-01 Redline: amber-dawn cloud canyon, dual-leg relay gantries & skyway approach arches.
 * - OP-02 Cloudbreak: cobalt cumulonimbus wall, rain-curtain squalls & Solis mooring rigs.
 * - OP-03 Ion Divide: monumental Storm Harvester basin with dual collector rings & plasma conduits.
 * - OP-04 Black Zenith: thin upper-atmosphere indigo sky, starfield, orbital lift & debris ring.
 */
export function buildMissionEnvironment(mission: MissionDef): BuiltEnvironment {
  const group = new THREE.Group();
  const animatedParts: THREE.Object3D[] = [];
  const p = MOOD_PALETTES[mission.environmentMood];
  const rng = createSeededRng(mission.seed ^ 0x51f9a2);

  // Rolling FBM GLSL lower cloud ocean deck (extends cleanly past horizon fog)
  const seaGeo = new THREE.PlaneGeometry(14800, 14800, 1, 1);
  seaGeo.rotateX(-Math.PI / 2);
  const cloudSeaMat = createCloudSeaMaterial(p);
  const cloudSea = new THREE.Mesh(seaGeo, cloudSeaMat);
  cloudSea.position.y = mission.id === 'black_zenith' ? 16 : 38;
  group.add(cloudSea);

  // Sculpted multi-lobe cumulus & anvil cloud formations
  const clusterCount =
    mission.id === 'cloudbreak' ? 68 : mission.id === 'redline' ? 50 : mission.id === 'ion_divide' ? 42 : 30;
  const lobesPerCluster = 4;
  const count = clusterCount * lobesPerCluster;
  const cloudGeo = createSculptedCloudGeo(mission.seed % 97);
  const litColor = new THREE.Color(p.cloudTint);
  const shadowColor = new THREE.Color(p.cloudShadow);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
    transparent: true,
    opacity: mission.id === 'cloudbreak' ? 0.93 : 0.88,
  });
  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, count);
  cloudMesh.frustumCulled = false;

  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3();
  const dummyMat = new THREE.Matrix4();
  const dummyColor = new THREE.Color();

  let idx = 0;
  for (let c = 0; c < clusterCount; c++) {
    const ang = rng() * Math.PI * 2;
    const dist = c < 18 ? 520 + rng() * 1150 : 1350 + rng() * 2650;
    let cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist - 750;

    // Keep central Redline approach corridor & gate sightlines clear
    if (mission.id === 'redline' && Math.abs(cx) < 340 && cz < 450 && cz > -2100) {
      cx = (cx >= 0 ? 1 : -1) * (440 + rng() * 560);
    }
    // Keep Solis Platform & Harvester center hubs legible
    if ((mission.id === 'cloudbreak' || mission.id === 'ion_divide') && Math.hypot(cx, cz + 850) < 420) {
      cx += (cx >= 0 ? 1 : -1) * 460;
    }

    const isAnvil = mission.id === 'cloudbreak' ? c % 2 === 0 : c % 3 === 0;
    const baseY =
      mission.id === 'cloudbreak'
        ? isAnvil
          ? 145 + rng() * 260
          : 70 + rng() * 120
        : mission.id === 'black_zenith'
          ? 24 + rng() * 68
          : 55 + rng() * 125;
    const baseScale =
      mission.id === 'cloudbreak'
        ? isAnvil
          ? 185 + rng() * 135
          : 140 + rng() * 95
        : mission.id === 'black_zenith'
          ? 110 + rng() * 90
          : 120 + rng() * 110;

    for (let lf = 0; lf < lobesPerCluster; lf++) {
      const isCrown = lf === lobesPerCluster - 1 && isAnvil;
      const spreadA = rng() * Math.PI * 2;
      const spreadR = lf === 0 ? 0 : (0.45 + rng() * 0.72) * baseScale;
      const ox = Math.cos(spreadA) * spreadR;
      const oz = Math.sin(spreadA) * spreadR;
      const oy = isCrown
        ? baseScale * (mission.id === 'cloudbreak' ? 1.02 : 0.62)
        : lf === 0
          ? 0
          : (0.14 + rng() * 0.28) * baseScale;
      const sx = (isCrown ? 1.24 : 0.92 + rng() * 0.56) * baseScale * (lf === 0 ? 1.38 : 0.88);
      const sz = (isCrown ? 1.08 : 0.85 + rng() * 0.52) * baseScale * (lf === 0 ? 1.18 : 0.84);
      const sy = (isCrown ? 0.58 : 0.34 + rng() * 0.24) * baseScale;

      dummyPos.set(cx + ox, baseY + oy, cz + oz);
      dummyQuat.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.06));
      dummyScale.set(sx, sy, sz);
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      cloudMesh.setMatrixAt(idx, dummyMat);

      // Height + slight distance tinting: cool shaded undersides, sunlit upper crowns
      const hFrac = clamp(oy / Math.max(1, baseScale) * 0.95 + (lf === 0 ? 0.15 : 0.42), 0.12, 1.0);
      dummyColor.copy(shadowColor).lerp(litColor, hFrac);
      dummyColor.offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.05);
      cloudMesh.setColorAt(idx, dummyColor);
      idx++;
    }
  }
  cloudMesh.instanceMatrix.needsUpdate = true;
  if (cloudMesh.instanceColor) cloudMesh.instanceColor.needsUpdate = true;
  cloudMesh.computeBoundingSphere();
  group.add(cloudMesh);

  // High-altitude sheared cirrus streaks (enhances altitude and flight-speed parallax)
  if (mission.id !== 'black_zenith') {
    const cirrusCount = mission.id === 'cloudbreak' ? 18 : 26;
    const cirrusGeo = new THREE.PlaneGeometry(1, 1);
    cirrusGeo.rotateX(-Math.PI / 2);
    const cirrusMat = new THREE.MeshBasicMaterial({
      color: p.cloudTint,
      transparent: true,
      opacity: mission.id === 'cloudbreak' ? 0.1 : 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const cirrusMesh = new THREE.InstancedMesh(cirrusGeo, cirrusMat, cirrusCount);
    cirrusMesh.frustumCulled = false;
    for (let i = 0; i < cirrusCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = 450 + rng() * 2900;
      dummyPos.set(Math.cos(a) * r, 1180 + rng() * 340, -900 + Math.sin(a) * r);
      dummyQuat.setFromEuler(new THREE.Euler(0, 0.35 + (rng() - 0.5) * 0.25, 0));
      dummyScale.set(220 + rng() * 340, 1, 28 + rng() * 52);
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      cirrusMesh.setMatrixAt(i, dummyMat);
    }
    cirrusMesh.instanceMatrix.needsUpdate = true;
    cirrusMesh.computeBoundingSphere();
    group.add(cirrusMesh);
  }

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x26344a,
    roughness: 0.48,
    metalness: 0.78,
  });
  const braceMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d66,
    roughness: 0.56,
    metalness: 0.65,
  });

  // Mission-specific monumental landmarks (distinct silhouettes, zero generic shared torus)
  addMissionLandmarks(mission.id, group, metalMat, braceMat, animatedParts, rng);

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, cloudSea, cloudSeaMat, cloudMesh, animatedParts, baseFogDensity: p.fogDensity, dispose };
}

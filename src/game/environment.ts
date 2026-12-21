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
    emissive: new THREE.Color(p.fogColor),
    emissiveIntensity: mission.id === 'black_zenith' ? 0.08 : 0.22,
    roughness: 0.98,
    metalness: 0.0,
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

  // High-altitude feathered cirrus streaks (soft procedural wisps, zero hard plane edges)
  let cirrusTex: THREE.CanvasTexture | null = null;
  if (mission.id !== 'black_zenith' && typeof document !== 'undefined') {
    const cCanvas = document.createElement('canvas');
    cCanvas.width = 256;
    cCanvas.height = 64;
    const cCtx = cCanvas.getContext('2d');
    if (cCtx) {
      cCtx.clearRect(0, 0, 256, 64);
      for (let w = 0; w < 9; w++) {
        const cx = 36 + rng() * 184;
        const cy = 18 + rng() * 28;
        const rx = 28 + rng() * 68;
        const ry = 4 + rng() * 9;
        const grad = cCtx.createRadialGradient(cx, cy, 1, cx, cy, rx);
        grad.addColorStop(0, 'rgba(255,255,255,0.42)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.18)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        cCtx.save();
        cCtx.translate(cx, cy);
        cCtx.scale(1, ry / rx);
        cCtx.translate(-cx, -cy);
        cCtx.fillStyle = grad;
        cCtx.beginPath();
        cCtx.arc(cx, cy, rx, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.restore();
      }
      cirrusTex = new THREE.CanvasTexture(cCanvas);
      cirrusTex.needsUpdate = true;
    }

    if (cirrusTex) {
      const cirrusCount = mission.id === 'cloudbreak' ? 18 : 26;
      const cirrusGeo = new THREE.PlaneGeometry(1, 1);
      cirrusGeo.rotateX(-Math.PI / 2);
      const cirrusMat = new THREE.MeshBasicMaterial({
        color: p.cloudTint,
        map: cirrusTex,
        transparent: true,
        opacity: mission.id === 'cloudbreak' ? 0.34 : 0.42,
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
        dummyScale.set(420 + rng() * 520, 1, 95 + rng() * 140);
        dummyMat.compose(dummyPos, dummyQuat, dummyScale);
        cirrusMesh.setMatrixAt(i, dummyMat);
      }
      cirrusMesh.instanceMatrix.needsUpdate = true;
      cirrusMesh.computeBoundingSphere();
      group.add(cirrusMesh);
    }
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
    cirrusTex?.dispose();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, cloudSea, cloudSeaMat, cloudMesh, animatedParts, baseFogDensity: p.fogDensity, dispose };
}

function addMissionLandmarks(
  missionId: MissionId,
  group: THREE.Group,
  metalMat: THREE.MeshStandardMaterial,
  braceMat: THREE.MeshStandardMaterial,
  animatedParts: THREE.Object3D[],
  rng: () => number
): void {
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.72 });
  const violetMat = new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.68 });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xf5a524, transparent: true, opacity: 0.76 });

  if (missionId === 'redline') {
    // Distant monumental Veyra orbital lift spire & subtle high horizon arc framing dawn corridor
    const lift = createSpire(metalMat, cyanMat, -520, -2950, 3600, 20, 48);
    group.add(lift);
    const farArc = new THREE.Mesh(
      new THREE.TorusGeometry(4200, 18, 6, 48, Math.PI * 0.72),
      new THREE.MeshBasicMaterial({ color: 0x26446b, transparent: true, opacity: 0.42 })
    );
    farArc.position.set(0, 1180, -1400);
    farArc.rotation.x = Math.PI * 0.44;
    farArc.rotation.z = -0.3;
    group.add(farArc);

    // Paired cross-braced relay gantries & skyway approach arches reading cleanly from afar
    for (let i = 0; i < 4; i++) {
      const z = -220 - i * 440;
      const archHalfW = 390;
      [-archHalfW, archHalfW].forEach((x) => {
        const pylon = new THREE.Group();
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(8, 20, 680, 8), metalMat);
        mast.position.y = 330;
        pylon.add(mast);
        // Structural side fin & beacon collar
        const crossArm = new THREE.Mesh(new THREE.BoxGeometry(58, 10, 14), braceMat);
        crossArm.position.y = 520;
        pylon.add(crossArm);
        const collar = new THREE.Mesh(new THREE.TorusGeometry(22, 3, 6, 16), cyanMat);
        collar.rotation.x = Math.PI / 2;
        collar.position.y = 640;
        pylon.add(collar);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(11, 10, 10), i % 2 === 0 ? cyanMat : amberMat);
        beacon.position.y = 678;
        pylon.add(beacon);
        pylon.position.set(x, 0, z);
        group.add(pylon);
      });

      // Overhead skyway arch spanning between paired gantries
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(archHalfW, 7.5, 6, 36, Math.PI),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x3f75a8 : 0x2e567d, transparent: true, opacity: 0.56 })
      );
      arch.position.set(0, 490, z);
      group.add(arch);
      // Glowing crown marker on each corridor arch
      const marker = new THREE.Mesh(new THREE.BoxGeometry(36, 8, 12), cyanMat);
      marker.position.set(0, 490 + archHalfW, z);
      group.add(marker);
    }
  } else if (missionId === 'cloudbreak') {
    // Imposing cobalt squall environment: dark rain curtains + braced industrial mooring rigs anchored to platform
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0x162942,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const cableMat = new THREE.MeshBasicMaterial({ color: 0x4b6a8a, transparent: true, opacity: 0.55 });
    const platCenter = new THREE.Vector3(0, 390, -680);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const dist = 560 + (i % 2) * 140;
      const bx = Math.cos(ang) * dist;
      const bz = -680 + Math.sin(ang) * dist;
      const buoy = new THREE.Group();
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(14, 30, 560, 8), metalMat);
      tower.position.y = 260;
      buoy.add(tower);
      // Heavy industrial lattice platform cap
      const cap = new THREE.Mesh(new THREE.BoxGeometry(74, 18, 74), braceMat);
      cap.position.y = 480;
      buoy.add(cap);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(42, 3.6, 6, 18), amberMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 505;
      buoy.add(ring);
      animatedParts.push(ring);
      buoy.position.set(bx, 0, bz);
      group.add(buoy);

      // Exact tension cable linking mooring rig cap toward Solis Platform apron
      const cableEnd = platCenter.clone().add(new THREE.Vector3(Math.cos(ang) * 140, 0, Math.sin(ang) * 140));
      group.add(createSpanBeam(new THREE.Vector3(bx, 470, bz), cableEnd, 2.5, 2.5, cableMat));

      // Tall storm rain-curtain squall shaft descending behind each mooring buoy
      const curtain = new THREE.Mesh(new THREE.CylinderGeometry(135, 190, 920, 10, 1, true), rainMat);
      curtain.position.set(bx * 1.48, 420, -680 + Math.sin(ang) * dist * 1.48);
      group.add(curtain);
    }
  } else if (missionId === 'ion_divide') {
    // Monumental Storm Harvester basin: dual counter-rotating collector halos + 6 braced capacitor pylons
    const hub = new THREE.Vector3(0, 610, -960);
    const haloOuter = new THREE.Mesh(new THREE.TorusGeometry(640, 10, 8, 56), violetMat);
    haloOuter.rotation.x = Math.PI / 2;
    haloOuter.position.set(0, 740, -960);
    group.add(haloOuter);
    animatedParts.push(haloOuter);

    const haloInner = new THREE.Mesh(
      new THREE.TorusGeometry(320, 5.5, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.45 })
    );
    haloInner.rotation.x = Math.PI / 2;
    haloInner.position.set(0, 520, -960);
    group.add(haloInner);
    animatedParts.push(haloInner);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const r = 640;
      const tx = Math.cos(ang) * r;
      const tz = -960 + Math.sin(ang) * r;
      const tower = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(15, 38, 1020, 8), metalMat);
      body.position.y = 495;
      tower.add(body);
      // Secondary armored transformer fins
      for (let f = 0; f < 3; f++) {
        const fa = (f / 3) * Math.PI * 2;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(10, 320, 48), braceMat);
        fin.position.set(Math.cos(fa) * 28, 540, Math.sin(fa) * 28);
        fin.rotation.y = -fa;
        tower.add(fin);
      }
      for (let k = 0; k < 3; k++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(44 - k * 7, 3.8, 8, 22), violetMat);
        coil.rotation.x = Math.PI / 2;
        coil.position.y = 420 + k * 145;
        tower.add(coil);
        animatedParts.push(coil);
      }
      tower.position.set(tx, 0, tz);
      group.add(tower);

      // Exact endpoint-anchored structural conduit linking outer ring to Storm Harvester crown
      if (i % 2 === 0) {
        group.add(createSpanBeam(new THREE.Vector3(tx, 740, tz), hub, 7, 7, violetMat));
        // Secondary lower structural truss brace
        group.add(
          createSpanBeam(new THREE.Vector3(tx, 460, tz), new THREE.Vector3(0, 460, -960), 6, 8, braceMat)
        );
      }
    }
  } else if (missionId === 'black_zenith') {
    // Rich upper-atmosphere starfield (420 stars across dual magnitude sizes)
    const starPositions = new Float32Array(420 * 3);
    for (let i = 0; i < 420; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = rng() * Math.PI * 0.44;
      const rad = 4700;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * rad;
      starPositions[i * 3 + 1] = 850 + Math.cos(phi) * rad * 0.72;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rad - 800;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xe2eeff, size: 16, transparent: true, opacity: 0.85, sizeAttenuation: true })
    );
    group.add(stars);

    // Broken upper orbital station ring segments (gives dramatic scale without plain single torus)
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x33476b,
      emissive: 0x1e2948,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      metalness: 0.75,
    });
    for (let seg = 0; seg < 4; seg++) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(3900, 34, 8, 28, Math.PI * 0.36), ringMat);
      arc.position.set(0, 1480, -650);
      arc.rotation.x = Math.PI * 0.43;
      arc.rotation.z = seg * (Math.PI * 0.5) + 0.18;
      group.add(arc);
    }

    // Colossal cross-braced orbital lift buttresses linked accurately to central tether
    const centerAnchorTop = new THREE.Vector3(0, 1220, -1650);
    const centerAnchorMid = new THREE.Vector3(0, 740, -1650);
    const buttressCount = 4;
    for (let i = 0; i < buttressCount; i++) {
      const ang = (i / buttressCount) * Math.PI * 2 + Math.PI / 4;
      const bx = Math.cos(ang) * 820;
      const bz = -1650 + Math.sin(ang) * 820;
      const buttress = createSpire(metalMat, violetMat, bx, bz, 2500, 16, 40);
      group.add(buttress);
      const gateRing = new THREE.Mesh(new THREE.TorusGeometry(98, 6, 8, 24), violetMat);
      gateRing.position.set(bx, 820, bz);
      gateRing.rotation.x = Math.PI / 2;
      group.add(gateRing);
      animatedParts.push(gateRing);

      // Exact endpoint-anchored upper & mid horizontal truss ribs linking buttress to central lift tether
      group.add(createSpanBeam(new THREE.Vector3(bx, 1220, bz), centerAnchorTop, 16, 12, braceMat));
      group.add(createSpanBeam(new THREE.Vector3(bx, 740, bz), centerAnchorMid, 12, 10, metalMat));
    }

    // Varied floating industrial wreckage plates & structural beams in orbital blockade field
    const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
    const debrisMesh = new THREE.InstancedMesh(debrisGeo, braceMat, 64);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const dc = new THREE.Color();
    for (let i = 0; i < 64; i++) {
      const a = rng() * Math.PI * 2;
      const rad = 520 + rng() * 1200;
      p.set(Math.cos(a) * rad, 440 + rng() * 760, -1420 + Math.sin(a) * rad);
      q.setFromEuler(new THREE.Euler(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI));
      const plate = i % 3 === 0;
      s.set(plate ? 34 + rng() * 38 : 10 + rng() * 18, plate ? 4 + rng() * 6 : 8 + rng() * 18, 20 + rng() * 48);
      m.compose(p, q, s);
      debrisMesh.setMatrixAt(i, m);
      dc.setHex(i % 4 === 0 ? 0x4b5e7a : 0x263248);
      debrisMesh.setColorAt(i, dc);
    }
    debrisMesh.instanceMatrix.needsUpdate = true;
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
    debrisMesh.computeBoundingSphere();
    group.add(debrisMesh);
  }
}

function createSpire(
  hullMat: THREE.Material,
  glowMat: THREE.Material,
  x: number,
  z: number,
  height: number,
  topR: number,
  botR: number
): THREE.Group {
  const g = new THREE.Group();
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(topR, botR, height, 10), hullMat);
  spine.position.y = height * 0.48;
  g.add(spine);
  for (let frac = 0.2; frac <= 0.8; frac += 0.2) {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(botR * 1.9, 5, 6, 20), glowMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = height * frac;
    g.add(collar);
  }
  g.position.set(x, 0, z);
  return g;
}

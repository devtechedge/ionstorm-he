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
  cloudSeaColor: number;
}

export const MOOD_PALETTES: Record<MissionDef['environmentMood'], MoodPalette> = {
  amber_dawn: {
    zenith: 0x0f2546,
    mid: 0x245a8f,
    horizon: 0xe9a360,
    sunColor: 0xffd89e,
    sunDir: [0.58, 0.22, -0.78],
    fogColor: 0x8ea4be,
    fogDensity: 0.00027,
    hemiSky: 0x8ec1ef,
    hemiGround: 0x735b49,
    cloudTint: 0xf1eae1,
    cloudSeaColor: 0xbecad9,
  },
  cobalt_squall: {
    zenith: 0x09172e,
    mid: 0x1a385e,
    horizon: 0x52789e,
    sunColor: 0xd0e2f7,
    sunDir: [-0.45, 0.36, -0.82],
    fogColor: 0x355070,
    fogDensity: 0.00046,
    hemiSky: 0x7aa4d6,
    hemiGround: 0x263549,
    cloudTint: 0x9ab0c8,
    cloudSeaColor: 0x5b7088,
  },
  ion_dusk: {
    zenith: 0x151136,
    mid: 0x342c6e,
    horizon: 0xb56491,
    sunColor: 0xffbc96,
    sunDir: [0.68, 0.18, -0.7],
    fogColor: 0x514378,
    fogDensity: 0.00038,
    hemiSky: 0x9d8ee0,
    hemiGround: 0x3d2e4d,
    cloudTint: 0xd2c0de,
    cloudSeaColor: 0x5c4f78,
  },
  black_zenith: {
    zenith: 0x070e21,
    mid: 0x16264a,
    horizon: 0x6f4b82,
    sunColor: 0xfde2b8,
    sunDir: [-0.32, 0.22, -0.92],
    fogColor: 0x283154,
    fogDensity: 0.00025,
    hemiSky: 0x6d84c9,
    hemiGround: 0x28213d,
    cloudTint: 0x9aa4c2,
    cloudSeaColor: 0x3d4968,
  },
};

export interface BuiltEnvironment {
  group: THREE.Group;
  cloudSea: THREE.Mesh;
  cloudMesh: THREE.InstancedMesh;
  animatedParts: THREE.Object3D[];
  baseFogDensity: number;
  dispose: () => void;
}

/**
 * Generates genuinely distinct seeded aerial combat environments for each operation:
 * - OP-01 Redline: amber dawn corridor with paired relay pylons & distant orbital lift arch.
 * - OP-02 Cloudbreak: towering cobalt cumulonimbus anvil wall & industrial mooring trusses.
 * - OP-03 Ion Divide: violet charged industrial basin with capacitor towers & rotating arc rings.
 * - OP-04 Black Zenith: monumental orbital-lift defense zone with floating barrier pylons & debris ring.
 */
export function buildMissionEnvironment(mission: MissionDef): BuiltEnvironment {
  const group = new THREE.Group();
  const animatedParts: THREE.Object3D[] = [];
  const p = MOOD_PALETTES[mission.environmentMood];
  const rng = createSeededRng(mission.seed ^ 0x51f9a2);

  // Lower cloud ocean deck
  const seaGeo = new THREE.PlaneGeometry(13000, 13000, 1, 1);
  seaGeo.rotateX(-Math.PI / 2);
  const seaMat = new THREE.MeshStandardMaterial({
    color: p.cloudSeaColor,
    roughness: 0.94,
    metalness: 0.02,
  });
  const cloudSea = new THREE.Mesh(seaGeo, seaMat);
  cloudSea.position.y = mission.id === 'black_zenith' ? 18 : 42;
  group.add(cloudSea);

  // Distinct cloud formation architecture per operation
  const clusterCount = mission.id === 'cloudbreak' ? 62 : mission.id === 'redline' ? 46 : mission.id === 'ion_divide' ? 40 : 34;
  const puffsPerCluster = 4;
  const count = clusterCount * puffsPerCluster;
  const puffGeo = new THREE.SphereGeometry(1, 12, 9);
  const puffMat = new THREE.MeshStandardMaterial({
    color: p.cloudTint,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: mission.id === 'cloudbreak' ? 0.94 : 0.9,
  });
  const cloudMesh = new THREE.InstancedMesh(puffGeo, puffMat, count);

  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3();
  const dummyMat = new THREE.Matrix4();
  const dummyColor = new THREE.Color();

  let idx = 0;
  for (let c = 0; c < clusterCount; c++) {
    const ang = rng() * Math.PI * 2;
    let dist = c < 14 ? 460 + rng() * 1150 : 1250 + rng() * 2400;
    let cx = Math.cos(ang) * dist;
    let cz = Math.sin(ang) * dist - 700;

    // Shape Redline as a readable canyon corridor with clear center approach
    if (mission.id === 'redline' && Math.abs(cx) < 280 && cz < 200 && cz > -1900) {
      cx = (cx >= 0 ? 1 : -1) * (360 + rng() * 520);
    }

    const isAnvil = mission.id === 'cloudbreak' ? c % 2 === 0 : c % 4 === 0;
    const baseY =
      mission.id === 'cloudbreak'
        ? isAnvil
          ? 160 + rng() * 220
          : 75 + rng() * 110
        : mission.id === 'black_zenith'
          ? 25 + rng() * 75
          : 60 + rng() * 110;
    const baseScale =
      mission.id === 'cloudbreak'
        ? isAnvil
          ? 185 + rng() * 115
          : 145 + rng() * 95
        : 125 + rng() * 105;

    for (let pf = 0; pf < puffsPerCluster; pf++) {
      const isCrown = pf === puffsPerCluster - 1 && isAnvil;
      const ox = pf === 0 ? 0 : (rng() - 0.5) * baseScale * 1.45;
      const oz = pf === 0 ? 0 : (rng() - 0.5) * baseScale * 1.25;
      const oy = isCrown
        ? baseScale * (mission.id === 'cloudbreak' ? 0.92 : 0.58)
        : pf === 0
          ? 0
          : (0.18 + rng() * 0.25) * baseScale;
      const sx = (isCrown ? 1.18 : 1.0 + rng() * 0.5) * baseScale * (pf === 0 ? 1.42 : 0.95);
      const sz = (isCrown ? 1.05 : 0.9 + rng() * 0.45) * baseScale * (pf === 0 ? 1.22 : 0.9);
      const sy = (isCrown ? 0.46 : 0.3 + rng() * 0.16) * baseScale;

      dummyPos.set(cx + ox, baseY + oy, cz + oz);
      dummyQuat.setFromEuler(new THREE.Euler(0, rng() * Math.PI, 0));
      dummyScale.set(sx, sy, sz);
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      cloudMesh.setMatrixAt(idx, dummyMat);

      const hShade = clamp((oy / Math.max(1, baseScale)) * 0.5 + 0.55, 0.68, 1.0);
      dummyColor.setRGB(
        hShade * (0.98 + rng() * 0.04),
        hShade * (0.96 + rng() * 0.03),
        Math.min(1, hShade * (isCrown ? 0.96 : 1.05))
      );
      cloudMesh.setColorAt(idx, dummyColor);
      idx++;
    }
  }
  cloudMesh.instanceMatrix.needsUpdate = true;
  if (cloudMesh.instanceColor) cloudMesh.instanceColor.needsUpdate = true;
  cloudMesh.computeBoundingSphere();
  group.add(cloudMesh);

  // Distant orbital ring silhouette shared across the Veyra Expanse theatre
  const orbitalRing = new THREE.Mesh(
    new THREE.TorusGeometry(4100, mission.id === 'black_zenith' ? 36 : 22, 8, 64),
    new THREE.MeshBasicMaterial({
      color: mission.id === 'black_zenith' ? 0x26395f : 0x1a2840,
      transparent: true,
      opacity: mission.id === 'black_zenith' ? 0.68 : 0.46,
    })
  );
  orbitalRing.position.set(0, 1450, -200);
  orbitalRing.rotation.x = Math.PI * 0.44;
  orbitalRing.rotation.z = 0.22;
  group.add(orbitalRing);

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x243247,
    roughness: 0.52,
    metalness: 0.72,
  });

  // Mission-specific monumental landmarks
  addMissionLandmarks(mission.id, group, metalMat, animatedParts, rng);

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, cloudSea, cloudMesh, animatedParts, baseFogDensity: p.fogDensity, dispose };
}

function addMissionLandmarks(
  missionId: MissionId,
  group: THREE.Group,
  metalMat: THREE.MeshStandardMaterial,
  animatedParts: THREE.Object3D[],
  rng: () => number
): void {
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.62 });
  const violetMat = new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.6 });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xf5a524, transparent: true, opacity: 0.7 });

  if (missionId === 'redline') {
    // Distant orbital lift spire framing the northern horizon
    const lift = createSpire(metalMat, cyanMat, -480, -2650, 3400, 18, 42);
    group.add(lift);
    // Skyway relay anchor pylons lining the flight corridor
    for (let i = 0; i < 4; i++) {
      const z = -220 - i * 420;
      const side = i % 2 === 0 ? -360 : 360;
      const pylon = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(8, 18, 660, 8), metalMat);
      mast.position.y = 330;
      pylon.add(mast);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(12, 10, 10), cyanMat);
      beacon.position.y = 668;
      pylon.add(beacon);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(64, 8, 8), metalMat);
      cross.position.y = 540;
      pylon.add(cross);
      pylon.position.set(side, 0, z);
      group.add(pylon);
    }
  } else if (missionId === 'cloudbreak') {
    // Industrial mooring buoys & flanking relay trusses framing Solis Platform
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const dist = 540 + (i % 2) * 140;
      const buoy = new THREE.Group();
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(12, 26, 480, 6), metalMat);
      tower.position.y = 220;
      buoy.add(tower);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(32, 3, 6, 18), amberMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 430;
      buoy.add(ring);
      animatedParts.push(ring);
      buoy.position.set(Math.cos(ang) * dist, 0, -650 + Math.sin(ang) * dist);
      group.add(buoy);
    }
  } else if (missionId === 'ion_divide') {
    // Ring of capacitor pylon arrays channeling arcs toward the Storm Harvester
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const r = 640;
      const tower = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(14, 34, 980, 8), metalMat);
      body.position.y = 480;
      tower.add(body);
      for (let k = 0; k < 3; k++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(38 - k * 6, 3.6, 8, 20), violetMat);
        coil.rotation.x = Math.PI / 2;
        coil.position.y = 420 + k * 140;
        tower.add(coil);
        animatedParts.push(coil);
      }
      tower.position.set(Math.cos(ang) * r, 0, -960 + Math.sin(ang) * r);
      group.add(tower);
    }
  } else if (missionId === 'black_zenith') {
    // Colossal orbital lift buttresses, barrier pylons & suspended debris ring
    const buttressCount = 4;
    for (let i = 0; i < buttressCount; i++) {
      const ang = (i / buttressCount) * Math.PI * 2 + Math.PI / 4;
      const buttress = createSpire(
        metalMat,
        violetMat,
        Math.cos(ang) * 780,
        -1650 + Math.sin(ang) * 780,
        2400,
        14,
        36
      );
      group.add(buttress);
      // Barrier gate ring spinning at upper deck
      const gateRing = new THREE.Mesh(new THREE.TorusGeometry(92, 5.5, 8, 24), violetMat);
      gateRing.position.set(Math.cos(ang) * 780, 820, -1650 + Math.sin(ang) * 780);
      gateRing.rotation.x = Math.PI / 2;
      group.add(gateRing);
      animatedParts.push(gateRing);
    }

    // Floating industrial debris chunks around the orbital blockade arena
    const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
    const debrisMesh = new THREE.InstancedMesh(debrisGeo, metalMat, 36);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (let i = 0; i < 36; i++) {
      const a = rng() * Math.PI * 2;
      const rad = 520 + rng() * 980;
      p.set(Math.cos(a) * rad, 480 + rng() * 640, -1350 + Math.sin(a) * rad);
      q.setFromEuler(new THREE.Euler(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI));
      s.set(16 + rng() * 34, 8 + rng() * 18, 18 + rng() * 42);
      m.compose(p, q, s);
      debrisMesh.setMatrixAt(i, m);
    }
    debrisMesh.instanceMatrix.needsUpdate = true;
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

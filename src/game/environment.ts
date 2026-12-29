import * as THREE from 'three';
import {
  AERIAL_GLSL,
  OUTPUT_GLSL,
  patchAerialMaterial,
  SKY_GLSL,
  type AtmosphereUniforms,
} from './atmosphere';
import { scaleUV } from './models';
import { createSeededRng } from './rng';
import type { ProceduralTexturePack } from './textures';
import type { MissionDef, MissionId } from './types';

export interface MissionLandmarks {
  group: THREE.Group;
  animatedParts: THREE.Object3D[];
  dispose: () => void;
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
  const spine = new THREE.Mesh(
    scaleUV(new THREE.CylinderGeometry(topR, botR, height, 16), (Math.PI * (topR + botR)) / 40, height / 40),
    hullMat
  );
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

/**
 * Mission-specific monumental landmarks (distinct silhouettes per operation). The terrain, ocean,
 * clouds and sky are built separately in world.ts / atmosphere.ts.
 */
export function buildMissionLandmarks(
  mission: MissionDef,
  uniforms: AtmosphereUniforms,
  tex: ProceduralTexturePack
): MissionLandmarks {
  const group = new THREE.Group();
  const animatedParts: THREE.Object3D[] = [];
  const rng = createSeededRng(mission.seed ^ 0x51f9a2);
  const aerial = <T extends THREE.Material>(m: T): T => patchAerialMaterial(m, uniforms);

  const plating = (color: number, emissive = 0x000000, emissiveIntensity = 0): THREE.MeshStandardMaterial =>
    aerial(
      new THREE.MeshStandardMaterial({
        map: tex.platingAlbedo,
        normalMap: tex.platingNormal,
        roughnessMap: tex.platingOrm,
        metalnessMap: tex.platingOrm,
        roughness: 1,
        metalness: 1,
        color,
        emissive,
        emissiveIntensity,
      })
    );
  const metalMat = plating(0xffffff);
  const braceMat = plating(0xc4ccd8);
  const cyanMat = aerial(new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.72 }));
  const violetMat = aerial(new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.68 }));
  const amberMat = aerial(new THREE.MeshBasicMaterial({ color: 0xf5a524, transparent: true, opacity: 0.76 }));

  addMissionLandmarks(mission.id, group, metalMat, braceMat, cyanMat, violetMat, amberMat, animatedParts, rng, aerial, plating, uniforms);

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, animatedParts, dispose };
}

function addMissionLandmarks(
  missionId: MissionId,
  group: THREE.Group,
  metalMat: THREE.MeshStandardMaterial,
  braceMat: THREE.MeshStandardMaterial,
  cyanMat: THREE.MeshBasicMaterial,
  violetMat: THREE.MeshBasicMaterial,
  amberMat: THREE.MeshBasicMaterial,
  animatedParts: THREE.Object3D[],
  rng: () => number,
  aerial: <T extends THREE.Material>(m: T) => T,
  plating: (color: number, emissive?: number, emissiveIntensity?: number) => THREE.MeshStandardMaterial,
  uniforms: AtmosphereUniforms
): void {
  if (missionId === 'redline') {
    // Distant monumental Veyra orbital lift spire & subtle high horizon arc framing dawn corridor
    const lift = createSpire(metalMat, cyanMat, -520, -2950, 3600, 20, 48);
    group.add(lift);
    const farArc = new THREE.Mesh(
      scaleUV(new THREE.TorusGeometry(4200, 18, 8, 64, Math.PI * 0.72), (2 * Math.PI * 4200) / 40, 3),
      plating(0x9fb4cc, 0x26446b, 0.25)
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
        const mast = new THREE.Mesh(scaleUV(new THREE.CylinderGeometry(8, 20, 680, 16), (Math.PI * 28) / 48, 680 / 48), metalMat);
        mast.position.y = 330;
        pylon.add(mast);
        const crossArm = new THREE.Mesh(scaleUV(new THREE.BoxGeometry(58, 10, 14), 4, 1), braceMat);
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

      const arch = new THREE.Mesh(
        scaleUV(new THREE.TorusGeometry(archHalfW, 7.5, 10, 48, Math.PI), (2 * Math.PI * archHalfW) / 24, 3),
        plating(0xffffff, i % 2 === 0 ? 0x3f75a8 : 0x2e567d, 0.55)
      );
      arch.position.set(0, 490, z);
      group.add(arch);
      const marker = new THREE.Mesh(new THREE.BoxGeometry(36, 8, 12), cyanMat);
      marker.position.set(0, 490 + archHalfW, z);
      group.add(marker);
    }
  } else if (missionId === 'cloudbreak') {
    const rainMat = new THREE.ShaderMaterial({
      uniforms: {
        uNoiseTex: uniforms.uNoiseTex,
        uIrrTex: uniforms.uIrrTex,
        uSkyTex: uniforms.uSkyTex,
        uSunColor: uniforms.uSunColor,
        uFogParams: uniforms.uFogParams,
        uFogTint: uniforms.uFogTint,
        uTime: uniforms.uTime,
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uNoiseTex;
        uniform sampler2D uIrrTex;
        uniform vec3 uSunColor;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        ${SKY_GLSL}
        ${AERIAL_GLSL}
        void main() {
          float n = texture2D(uNoiseTex, vec2(vUv.x * 5.0, vUv.y * 0.55 + uTime * 0.32)).r;
          float streak = smoothstep(0.42, 0.78, n);
          float edge = smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.78, 1.0, vUv.y));
          float a = (0.12 + 0.34 * streak) * edge;
          vec3 amb = texture2D(uIrrTex, vec2(0.25, 0.5)).rgb;
          vec3 col = mix(vec3(0.08, 0.11, 0.16), vec3(0.42, 0.48, 0.56), streak) * (amb + uSunColor * 0.2);
          col = aerialApply(col, vWorldPos, cameraPosition);
          gl_FragColor = vec4(col, a);
          ${OUTPUT_GLSL}
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const cableMat = aerial(new THREE.MeshBasicMaterial({ color: 0x4b6a8a, transparent: true, opacity: 0.55 }));
    const platCenter = new THREE.Vector3(0, 390, -680);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const dist = 560 + (i % 2) * 140;
      const bx = Math.cos(ang) * dist;
      const bz = -680 + Math.sin(ang) * dist;
      const buoy = new THREE.Group();
      const tower = new THREE.Mesh(scaleUV(new THREE.CylinderGeometry(14, 30, 560, 16), (Math.PI * 44) / 48, 560 / 48), metalMat);
      tower.position.y = 260;
      buoy.add(tower);
      const cap = new THREE.Mesh(scaleUV(new THREE.BoxGeometry(74, 18, 74), 5, 2), braceMat);
      cap.position.y = 480;
      buoy.add(cap);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(42, 3.6, 6, 18), amberMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 505;
      buoy.add(ring);
      animatedParts.push(ring);
      buoy.position.set(bx, 0, bz);
      group.add(buoy);

      const cableEnd = platCenter.clone().add(new THREE.Vector3(Math.cos(ang) * 140, 0, Math.sin(ang) * 140));
      group.add(createSpanBeam(new THREE.Vector3(bx, 470, bz), cableEnd, 2.5, 2.5, cableMat));

      const curtain = new THREE.Mesh(new THREE.CylinderGeometry(135, 190, 920, 10, 1, true), rainMat);
      curtain.position.set(bx * 1.48, 420, -680 + Math.sin(ang) * dist * 1.48);
      group.add(curtain);
    }
  } else if (missionId === 'ion_divide') {
    const hub = new THREE.Vector3(0, 610, -960);
    // The charged collector rings and conduits light the towers and sea around them
    for (const [lx, ly, lz, intensity] of [
      [0, 610, -960, 420000],
      [-640, 700, -960, 260000],
      [640, 700, -960, 260000],
    ]) {
      const light = new THREE.PointLight(0xd946ef, intensity, 2200, 2);
      light.position.set(lx, ly, lz);
      group.add(light);
    }
    const haloOuter = new THREE.Mesh(new THREE.TorusGeometry(640, 10, 8, 56), violetMat);
    haloOuter.rotation.x = Math.PI / 2;
    haloOuter.position.set(0, 740, -960);
    group.add(haloOuter);
    animatedParts.push(haloOuter);

    const haloInner = new THREE.Mesh(
      new THREE.TorusGeometry(320, 5.5, 8, 40),
      aerial(new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.45 }))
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
      const body = new THREE.Mesh(scaleUV(new THREE.CylinderGeometry(15, 38, 1020, 16), (Math.PI * 53) / 48, 1020 / 48), metalMat);
      body.position.y = 495;
      tower.add(body);
      for (let f = 0; f < 3; f++) {
        const fa = (f / 3) * Math.PI * 2;
        const fin = new THREE.Mesh(scaleUV(new THREE.BoxGeometry(10, 320, 48), 2, 12), braceMat);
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

      if (i % 2 === 0) {
        group.add(createSpanBeam(new THREE.Vector3(tx, 740, tz), hub, 7, 7, violetMat));
        group.add(
          createSpanBeam(new THREE.Vector3(tx, 460, tz), new THREE.Vector3(0, 460, -960), 6, 8, braceMat)
        );
      }
    }
  } else if (missionId === 'black_zenith') {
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

    const ringMat = aerial(
      new THREE.MeshStandardMaterial({
        color: 0x33476b,
        emissive: 0x1e2948,
        emissiveIntensity: 0.45,
        roughness: 0.5,
        metalness: 0.75,
      })
    );
    for (let seg = 0; seg < 4; seg++) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(3900, 34, 8, 28, Math.PI * 0.36), ringMat);
      arc.position.set(0, 1480, -650);
      arc.rotation.x = Math.PI * 0.43;
      arc.rotation.z = seg * (Math.PI * 0.5) + 0.18;
      group.add(arc);
    }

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

      group.add(createSpanBeam(new THREE.Vector3(bx, 1220, bz), centerAnchorTop, 16, 12, braceMat));
      group.add(createSpanBeam(new THREE.Vector3(bx, 740, bz), centerAnchorMid, 12, 10, metalMat));
    }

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
      dc.setHex(i % 4 === 0 ? 0xb0bccb : 0x7f8da3);
      debrisMesh.setColorAt(i, dc);
    }
    debrisMesh.instanceMatrix.needsUpdate = true;
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
    debrisMesh.computeBoundingSphere();
    group.add(debrisMesh);
  }
}

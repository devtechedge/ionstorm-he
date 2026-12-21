import * as THREE from 'three';
import type { EnemyArchetype, StructureEntity } from './types';
import type { ProceduralTexturePack } from './textures';

export interface PlayerJetRig {
  root: THREE.Group;
  afterburners: THREE.Mesh[];
  leftAileron: THREE.Mesh;
  rightAileron: THREE.Mesh;
  leftRudder: THREE.Mesh;
  rightRudder: THREE.Mesh;
  navLights: THREE.Mesh[];
}

export interface CockpitRig {
  root: THREE.Group;
  stickPivot: THREE.Group;
  throttleLever: THREE.Mesh;
  warningLight: THREE.Mesh;
  warningMat: THREE.MeshStandardMaterial;
  hudGlassMat: THREE.MeshStandardMaterial;
}

export interface EnemyMeshRig {
  root: THREE.Group;
  hitMaterials: THREE.MeshStandardMaterial[];
  shieldShell: THREE.Mesh | null;
  cloakMaterials: THREE.Material[];
  spinner: THREE.Object3D | null;
  telegraphLight: THREE.Mesh | null;
  componentMeshes: Map<string, THREE.Object3D>;
}

/**
 * Sculpted composite VX-9 Wraith Interceptor exterior model (nose points along -Z).
 */
export function buildVX9Wraith(tex: ProceduralTexturePack, isSoftwareGl: boolean): PlayerJetRig {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    map: tex.hullAlbedo,
    bumpMap: tex.hullBump,
    bumpScale: 0.09,
    color: 0xd4dfec,
    metalness: 0.65,
    roughness: 0.32,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x161f2b,
    metalness: 0.78,
    roughness: 0.38,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0xa2b1c2,
    metalness: 0.9,
    roughness: 0.2,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf7be6e,
    metalness: 0.22,
    roughness: 0.06,
    transparent: true,
    opacity: isSoftwareGl ? 0.56 : 0.68,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const navRedMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });
  const navGreenMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });

  // Central sculpted blended chine fuselage
  const fuselageGeo = new THREE.CylinderGeometry(0.46, 1.18, 11.6, 12);
  fuselageGeo.rotateX(Math.PI / 2);
  fuselageGeo.scale(1.52, 0.5, 1.0);
  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  root.add(fuselage);

  // Side stealth chines blending fuselage into wing roots
  const chineShape = new THREE.Shape();
  chineShape.moveTo(0.8, 5.4);
  chineShape.lineTo(1.98, 1.75);
  chineShape.lineTo(1.96, -4.65);
  chineShape.lineTo(0.76, -5.2);
  chineShape.closePath();
  const chineGeo = new THREE.ExtrudeGeometry(chineShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  chineGeo.rotateX(-Math.PI / 2);
  const chineR = new THREE.Mesh(chineGeo, darkTrimMat);
  chineR.position.set(0, -0.11, -0.5);
  root.add(chineR);
  const chineL = new THREE.Mesh(chineGeo, darkTrimMat);
  chineL.scale.x = -1;
  chineL.position.set(0, -0.11, -0.5);
  root.add(chineL);

  // Sharp stealth nose cone + dielectric radome collar + EO/IR chin pod + pitot
  const noseGeo = new THREE.ConeGeometry(0.66, 5.2, 12);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.22, 0.54, 1.0);
  const nose = new THREE.Mesh(noseGeo, darkTrimMat);
  nose.position.set(0, -0.04, -7.75);
  root.add(nose);

  const noseCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.64, 0.35, 12).rotateX(Math.PI / 2),
    titaniumMat
  );
  noseCollar.scale.set(1.24, 0.58, 1);
  noseCollar.position.set(0, -0.03, -5.2);
  root.add(noseCollar);

  const irstPod = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), canopyMat);
  irstPod.scale.set(0.95, 0.72, 1.3);
  irstPod.position.set(0, -0.24, -6.3);
  root.add(irstPod);

  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.055, 1.3, 6).rotateX(Math.PI / 2), titaniumMat);
  pitot.position.set(0, -0.05, -10.75);
  root.add(pitot);

  // Sculpted dorsal spine, refueling hatch, & twin avionics blade antennae
  const spineShape = new THREE.Shape();
  spineShape.moveTo(-0.62, 0);
  spineShape.lineTo(0.62, 0);
  spineShape.lineTo(0.42, 0.42);
  spineShape.lineTo(-0.42, 0.42);
  spineShape.closePath();
  const spineGeo = new THREE.ExtrudeGeometry(spineShape, { depth: 6.8, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.06, bevelSegments: 2 });
  const spine = new THREE.Mesh(spineGeo, hullMat);
  spine.position.set(0, 0.22, -1.9);
  root.add(spine);

  const ant = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.62), titaniumMat);
  ant.position.set(0, 0.86, 0.35);
  ant.rotation.x = -0.28;
  root.add(ant);
  const antRear = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.44), darkTrimMat);
  antRear.position.set(0, 0.78, 2.25);
  antRear.rotation.x = -0.3;
  root.add(antRear);

  // Dark cockpit tub & pilot ejection headrest visible beneath amber-gold bubble canopy
  const tub = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.32, 2.35), darkTrimMat);
  tub.position.set(0, 0.32, -2.6);
  root.add(tub);
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.24), titaniumMat);
  headrest.position.set(0, 0.56, -1.95);
  headrest.rotation.x = -0.18;
  root.add(headrest);

  // Bubble amber-gold canopy + sculpted front/rear arch frames
  const canopyGeo = new THREE.SphereGeometry(0.76, 20, 14);
  canopyGeo.scale(0.84, 0.62, 2.75);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.52, -2.55);
  root.add(canopy);
  const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.042, 6, 16, Math.PI), darkTrimMat);
  canopyFrame.scale.set(1.0, 0.68, 1.0);
  canopyFrame.position.set(0, 0.5, -1.68);
  canopyFrame.rotation.x = -0.32;
  root.add(canopyFrame);
  const frontArch = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.032, 6, 14, Math.PI), titaniumMat);
  frontArch.scale.set(0.92, 0.6, 1.0);
  frontArch.position.set(0, 0.45, -3.5);
  frontArch.rotation.x = -0.52;
  root.add(frontArch);

  // Swept cranked-arrow delta wings (extruded w/ beveled airfoil edge) + leading-edge titanium strips
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.85, 2.05);
  wingShape.lineTo(6.35, -2.45);
  wingShape.lineTo(6.48, -3.58);
  wingShape.lineTo(2.55, -3.18);
  wingShape.lineTo(0.85, -4.1);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  wingGeo.rotateX(-Math.PI / 2);

  const rightWing = new THREE.Mesh(wingGeo, hullMat);
  rightWing.position.set(0.2, -0.1, -0.4);
  root.add(rightWing);
  const leftWing = new THREE.Mesh(wingGeo, hullMat);
  leftWing.scale.x = -1;
  leftWing.position.set(-0.2, -0.1, -0.4);
  root.add(leftWing);

  // Cyan formation slime lights on wingroots
  const slimeGeo = new THREE.BoxGeometry(0.14, 0.045, 1.25);
  [-1.95, 1.95].forEach((x) => {
    const s = new THREE.Mesh(slimeGeo, cyanGlowMat);
    s.position.set(x, 0.16, 0.25);
    root.add(s);
  });

  // Swept forward canards (extruded delta profile)
  const canardShape = new THREE.Shape();
  canardShape.moveTo(0, 0.85);
  canardShape.lineTo(1.75, -0.45);
  canardShape.lineTo(1.65, -0.95);
  canardShape.lineTo(0, -0.55);
  canardShape.closePath();
  const canardGeo = new THREE.ExtrudeGeometry(canardShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1 });
  canardGeo.rotateX(-Math.PI / 2);
  const canardR = new THREE.Mesh(canardGeo, titaniumMat);
  canardR.position.set(0.92, -0.02, -4.45);
  root.add(canardR);
  const canardL = new THREE.Mesh(canardGeo, titaniumMat);
  canardL.scale.x = -1;
  canardL.position.set(-0.92, -0.02, -4.45);
  root.add(canardL);

  // Control surfaces (moving ailerons/elevons + swept canted twin rudders)
  const aileronGeo = new THREE.BoxGeometry(2.15, 0.11, 0.52);
  const leftAileron = new THREE.Mesh(aileronGeo, darkTrimMat);
  leftAileron.position.set(-4.05, -0.02, 2.86);
  root.add(leftAileron);
  const rightAileron = new THREE.Mesh(aileronGeo, darkTrimMat);
  rightAileron.position.set(4.05, -0.02, 2.86);
  root.add(rightAileron);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(2.65, 0);
  tailShape.lineTo(1.75, 2.45);
  tailShape.lineTo(0.85, 2.45);
  tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
  tailGeo.rotateY(Math.PI / 2);
  tailGeo.translate(-0.06, -1.0, 1.3);
  const leftRudder = new THREE.Mesh(tailGeo, hullMat);
  leftRudder.position.set(-1.62, 1.05, 3.8);
  leftRudder.rotation.z = 0.36;
  root.add(leftRudder);
  const rightRudder = new THREE.Mesh(tailGeo, hullMat);
  rightRudder.position.set(1.62, 1.05, 3.8);
  rightRudder.rotation.z = -0.36;
  root.add(rightRudder);

  // Recessed twin diverterless side air intakes with angled splitter lips & dark cores
  const intakeGeo = new THREE.BoxGeometry(1.06, 0.72, 4.4);
  const intakeCoreGeo = new THREE.BoxGeometry(0.82, 0.5, 0.25);
  const intakeCoreMat = new THREE.MeshBasicMaterial({ color: 0x05080f });
  [-1.34, 1.34].forEach((x) => {
    const intake = new THREE.Mesh(intakeGeo, darkTrimMat);
    intake.position.set(x, -0.18, -1.85);
    root.add(intake);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.1, 0.65), titaniumMat);
    lip.position.set(x, 0.19, -3.95);
    lip.rotation.x = 0.24;
    root.add(lip);
    const core = new THREE.Mesh(intakeCoreGeo, intakeCoreMat);
    core.position.set(x, -0.18, -4.02);
    root.add(core);
  });

  // Twin serrated thrust-vectoring petal nozzles & dual-layer afterburner cones
  const nozzleGeo = new THREE.CylinderGeometry(0.46, 0.59, 1.32, 16);
  nozzleGeo.rotateX(Math.PI / 2);
  const petalGeo = new THREE.BoxGeometry(0.16, 0.08, 0.78);
  const burnerOuterGeo = new THREE.ConeGeometry(0.46, 4.4, 12);
  burnerOuterGeo.rotateX(Math.PI / 2);
  const burnerInnerGeo = new THREE.ConeGeometry(0.24, 2.8, 10);
  burnerInnerGeo.rotateX(Math.PI / 2);
  const burnerMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const burnerCoreMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const afterburners: THREE.Mesh[] = [];
  [-0.84, 0.84].forEach((x) => {
    const nozzle = new THREE.Mesh(nozzleGeo, titaniumMat);
    nozzle.position.set(x, 0.0, 5.75);
    root.add(nozzle);

    for (let k = 0; k < 8; k++) {
      const ang = (k * Math.PI * 2) / 8;
      const petal = new THREE.Mesh(petalGeo, darkTrimMat);
      petal.position.set(x + Math.cos(ang) * 0.49, Math.sin(ang) * 0.49, 6.22);
      petal.rotation.z = ang + Math.PI / 2;
      root.add(petal);
    }

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.06, 6, 16), cyanGlowMat);
    ring.position.set(x, 0, 6.38);
    root.add(ring);

    const flame = new THREE.Mesh(burnerOuterGeo, burnerMat.clone());
    flame.position.set(x, 0.0, 8.25);
    const core = new THREE.Mesh(burnerInnerGeo, burnerCoreMat);
    core.position.set(0, 0, -0.75);
    flame.add(core);
    root.add(flame);
    afterburners.push(flame);
  });

  // Under-wing weapon pylons, wingtip rails & finned AIM missiles
  const pylonGeo = new THREE.BoxGeometry(0.14, 0.34, 1.6);
  const missileBodyGeo = new THREE.CylinderGeometry(0.1, 0.1, 2.3, 8).rotateX(Math.PI / 2);
  const missileTipGeo = new THREE.ConeGeometry(0.1, 0.48, 8).rotateX(-Math.PI / 2);
  const missileFinGeo = new THREE.BoxGeometry(0.38, 0.03, 0.32);
  const mountMissile = (x: number, y: number, z: number) => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.add(new THREE.Mesh(missileBodyGeo, titaniumMat));
    const tip = new THREE.Mesh(missileTipGeo, darkTrimMat);
    tip.position.z = -1.39;
    grp.add(tip);
    const finA = new THREE.Mesh(missileFinGeo, darkTrimMat);
    finA.position.z = 0.85;
    grp.add(finA);
    const finB = new THREE.Mesh(missileFinGeo, darkTrimMat);
    finB.position.z = 0.85;
    finB.rotation.z = Math.PI / 2;
    grp.add(finB);
    root.add(grp);
  };
  [
    { x: -3.25, z: 1.05 },
    { x: -4.65, z: 1.8 },
    { x: 3.25, z: 1.05 },
    { x: 4.65, z: 1.8 },
  ].forEach(({ x, z }) => {
    const pylon = new THREE.Mesh(pylonGeo, darkTrimMat);
    pylon.position.set(x, -0.22, z);
    root.add(pylon);
    mountMissile(x, -0.44, z - 0.1);
  });
  // Wingtip launch rails + slim missiles
  [-6.62, 6.62].forEach((x) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 2.0), darkTrimMat);
    rail.position.set(x, 0.02, 2.6);
    root.add(rail);
  });

  // Navigation lights (port red, starboard green, tail cyan strobe)
  const navLights: THREE.Mesh[] = [];
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), navRedMat);
  navL.position.set(-6.55, 0.04, 2.95);
  root.add(navL);
  navLights.push(navL);

  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), navGreenMat);
  navR.position.set(6.55, 0.04, 2.95);
  root.add(navR);
  navLights.push(navR);

  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), cyanGlowMat);
  strobe.position.set(0, 0.85, 5.15);
  root.add(strobe);
  navLights.push(strobe);

  return { root, afterburners, leftAileron, rightAileron, leftRudder, rightRudder, navLights };
}

/**
 * First-person VX-9 Wraith cockpit shell attached to the player camera.
 * Keeps the central sightline wide open while showcasing streamlined canopy arches,
 * lower glareshield coaming, sharp live updating MFDs & animated controls.
 */
export function buildWraithCockpit(tex: ProceduralTexturePack): CockpitRig {
  const root = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x131a24,
    metalness: 0.8,
    roughness: 0.34,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x415269,
    metalness: 0.88,
    roughness: 0.22,
  });

  const noseMat = new THREE.MeshStandardMaterial({
    map: tex.hullAlbedo,
    bumpMap: tex.hullBump,
    bumpScale: 0.06,
    color: 0x6f839c,
    metalness: 0.6,
    roughness: 0.36,
  });

  const hudGlassMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x0e7490,
    emissiveIntensity: 0.42,
    transparent: true,
    opacity: 0.09,
    roughness: 0.05,
    metalness: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Forward jet nose visible beyond the canopy glass
  const noseGeo = new THREE.ConeGeometry(0.62, 5.4, 10);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.18, 0.4, 1.0);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, -0.84, -3.65);
  root.add(nose);

  // Subtle nose leading stripe for banking orientation
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.024, 3.0),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.82 })
  );
  stripe.position.set(0, -0.62, -3.15);
  root.add(stripe);

  // Slim sculpted canopy struts & upper bow (minimized obstruction)
  const leftArch = new THREE.Mesh(new THREE.BoxGeometry(0.056, 1.54, 0.072), frameMat);
  leftArch.position.set(-0.98, 0.2, -0.82);
  leftArch.rotation.z = -0.35;
  leftArch.rotation.x = 0.28;
  root.add(leftArch);

  const rightArch = new THREE.Mesh(new THREE.BoxGeometry(0.056, 1.54, 0.072), frameMat);
  rightArch.position.set(0.98, 0.2, -0.82);
  rightArch.rotation.z = 0.35;
  rightArch.rotation.x = 0.28;
  root.add(rightArch);

  const topBow = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.044, 0.072), frameMat);
  topBow.position.set(0, 0.91, -0.58);
  root.add(topBow);

  // Brushed titanium grab handles inside canopy bow
  [-0.56, 0.56].forEach((x) => {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.22, 6).rotateZ(Math.PI / 2), trimMat);
    handle.position.set(x, 0.85, -0.55);
    root.add(handle);
  });

  // Side cockpit rails
  const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 1.9), trimMat);
  leftRail.position.set(-0.98, -0.5, -0.4);
  root.add(leftRail);
  const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 1.9), trimMat);
  rightRail.position.set(0.98, -0.5, -0.4);
  root.add(rightRail);

  // Streamlined lower angled glareshield / instrument coaming
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 0.66), frameMat);
  dash.position.set(0, -0.59, -1.06);
  dash.rotation.x = 0.2;
  root.add(dash);

  // Crisp metallic MFD bezels framing the 3 live displays (fitted cleanly inside camera frustum)
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x263244, metalness: 0.82, roughness: 0.3 });
  const mfdSideBezel = new THREE.BoxGeometry(0.325, 0.23, 0.02);
  const mfdCenterBezel = new THREE.BoxGeometry(0.345, 0.22, 0.02);
  const mfdGeo = new THREE.PlaneGeometry(0.305, 0.21);

  const mfdL = new THREE.Mesh(mfdGeo, new THREE.MeshBasicMaterial({ map: tex.mfdLeft }));
  mfdL.position.set(-0.42, -0.41, -0.89);
  mfdL.rotation.x = -0.2;
  mfdL.rotation.y = 0.15;
  const bzL = new THREE.Mesh(mfdSideBezel, bezelMat);
  bzL.position.z = -0.012;
  mfdL.add(bzL);
  root.add(mfdL);

  const mfdC = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.198), new THREE.MeshBasicMaterial({ map: tex.mfdCenter }));
  mfdC.position.set(0, -0.42, -0.92);
  mfdC.rotation.x = -0.2;
  const bzC = new THREE.Mesh(mfdCenterBezel, bezelMat);
  bzC.position.z = -0.012;
  mfdC.add(bzC);
  root.add(mfdC);

  const mfdR = new THREE.Mesh(mfdGeo, new THREE.MeshBasicMaterial({ map: tex.mfdRight }));
  mfdR.position.set(0.42, -0.41, -0.89);
  mfdR.rotation.x = -0.2;
  mfdR.rotation.y = -0.15;
  const bzR = new THREE.Mesh(mfdSideBezel, bezelMat);
  bzR.position.z = -0.012;
  mfdR.add(bzR);
  root.add(mfdR);

  // Sleek HUD Combiner glass angled cleanly above center coaming
  const hudFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.22, 0.015), trimMat);
  hudFrameL.position.set(-0.26, -0.195, -0.94);
  hudFrameL.rotation.x = -0.34;
  hudFrameL.rotation.z = -0.05;
  root.add(hudFrameL);
  const hudFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.22, 0.015), trimMat);
  hudFrameR.position.set(0.26, -0.195, -0.94);
  hudFrameR.rotation.x = -0.34;
  hudFrameR.rotation.z = 0.05;
  root.add(hudFrameR);
  const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), hudGlassMat);
  hudGlass.position.set(0, -0.195, -0.94);
  hudGlass.rotation.x = -0.34;
  root.add(hudGlass);
  const hudBaseBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.02, 0.036), trimMat);
  hudBaseBar.position.set(0, -0.31, -0.91);
  root.add(hudBaseBar);

  // Master Caution warning light bar mounted cleanly on top of the HUD base bar
  const warningMat = new THREE.MeshStandardMaterial({
    color: 0x3b2210,
    emissive: 0xf5a524,
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });
  const warningLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.022), warningMat);
  warningLight.position.set(0, -0.295, -0.895);
  root.add(warningLight);

  // Animated control stick
  const stickPivot = new THREE.Group();
  stickPivot.position.set(0, -0.8, -0.5);
  const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.26, 8), trimMat);
  stickShaft.position.y = 0.13;
  stickPivot.add(stickShaft);
  const stickGrip = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.085, 0.058), frameMat);
  stickGrip.position.y = 0.26;
  stickPivot.add(stickGrip);
  root.add(stickPivot);

  // Animated throttle lever
  const throttleLever = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.04, 0.13), trimMat);
  throttleLever.position.set(-0.68, -0.57, -0.44);
  root.add(throttleLever);

  // Subtle cyan side rail light strips
  const railGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.72 });
  const railGlowL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.56), railGlowMat);
  railGlowL.position.set(-0.9, -0.43, -0.55);
  root.add(railGlowL);
  const railGlowR = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.56), railGlowMat);
  railGlowR.position.set(0.9, -0.43, -0.55);
  root.add(railGlowR);

  return { root, stickPivot, throttleLever, warningLight, warningMat, hudGlassMat };
}

/**
 * Distinct composite procedural silhouettes for all 6 enemy archetypes + Boss Archon-IX.
 */
export function buildEnemyMesh(
  archetype: EnemyArchetype,
  tex: ProceduralTexturePack,
  isFriendly = false,
  componentIds: string[] = []
): EnemyMeshRig {
  const root = new THREE.Group();
  const hitMaterials: THREE.MeshStandardMaterial[] = [];
  const cloakMaterials: THREE.Material[] = [];
  const componentMeshes = new Map<string, THREE.Object3D>();
  let spinner: THREE.Object3D | null = null;
  let shieldShell: THREE.Mesh | null = null;

  const accentHex = isFriendly ? 0x22d3ee : archetype === 'boss_archon' ? 0xf43f5e : 0xd946ef;
  const hullColor = isFriendly ? 0x3b6588 : archetype === 'phantom' ? 0x161224 : archetype === 'guardian' ? 0x2d243b : 0x241d34;

  const mainMat = new THREE.MeshStandardMaterial({
    map: isFriendly ? tex.hullAlbedo : tex.hostileHull,
    color: hullColor,
    metalness: 0.72,
    roughness: 0.34,
    transparent: archetype === 'phantom',
    opacity: 1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isFriendly ? 0x8ea4b8 : 0x4b3863,
    metalness: 0.85,
    roughness: 0.24,
    transparent: archetype === 'phantom',
    opacity: 1,
  });
  const energyMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.5,
    roughness: 0.15,
    metalness: 0.1,
    transparent: archetype === 'phantom',
    opacity: 1,
  });

  hitMaterials.push(mainMat, trimMat);
  cloakMaterials.push(mainMat, trimMat, energyMat);

  const telegraphLight = new THREE.Mesh(
    new THREE.SphereGeometry(archetype === 'boss_archon' ? 7 : 2.0, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.0 })
  );
  telegraphLight.position.set(0, 0, archetype === 'boss_archon' ? -24 : -7.5);
  root.add(telegraphLight);

  if (archetype === 'scout') {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 0), mainMat);
    core.scale.set(1.25, 0.52, 2.35);
    root.add(core);
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 6.8), trimMat);
      blade.position.set(Math.cos(ang) * 4.1, Math.sin(ang) * 2.4, 0.9);
      blade.rotation.z = ang;
      root.add(blade);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 1.8), energyMat);
      tip.position.set(Math.cos(ang) * 4.9, Math.sin(ang) * 2.9, 3.6);
      tip.rotation.z = ang;
      root.add(tip);
    }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 10), energyMat);
    eye.position.set(0, 0, -4.5);
    root.add(eye);
  } else if (archetype === 'interceptor') {
    const body = new THREE.Mesh(new THREE.ConeGeometry(2.5, 14.5, 6), mainMat);
    body.rotateX(-Math.PI / 2);
    body.scale.set(1.12, 0.44, 1);
    root.add(body);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 9.2), trimMat);
    spine.position.set(0, 0.45, 1.2);
    root.add(spine);
    // Forward-swept needle wings for instant hostile silhouette recognition
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0.8, -2.2);
    wingShape.lineTo(9.2, 2.6);
    wingShape.lineTo(9.4, 1.2);
    wingShape.lineTo(2.4, -3.4);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 1 });
    wingGeo.rotateX(-Math.PI / 2);
    const wingR = new THREE.Mesh(wingGeo, trimMat);
    wingR.position.set(0.2, 0.1, 1.4);
    root.add(wingR);
    const wingL = new THREE.Mesh(wingGeo, trimMat);
    wingL.scale.x = -1;
    wingL.position.set(-0.2, 0.1, 1.4);
    root.add(wingL);
    const finL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 3.2), mainMat);
    finL.position.set(-2.0, 1.0, 4.4);
    finL.rotation.z = 0.35;
    root.add(finL);
    const finR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 3.2), mainMat);
    finR.position.set(2.0, 1.0, 4.4);
    finR.rotation.z = -0.35;
    root.add(finR);
    const thruster = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 2.0, 10), energyMat);
    thruster.rotateX(Math.PI / 2);
    thruster.position.set(0, 0, 6.4);
    root.add(thruster);
  } else if (archetype === 'lance') {
    const spine = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 14), mainMat);
    root.add(spine);
    const prongL = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.25, 18), trimMat);
    prongL.position.set(-2.85, 0, -5.0);
    root.add(prongL);
    const prongR = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.25, 18), trimMat);
    prongR.position.set(2.85, 0, -5.0);
    root.add(prongR);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.65, 1.8), mainMat);
    bridge.position.set(0, 0, -9.5);
    root.add(bridge);
    const railGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 15.5, 8), energyMat);
    railGlow.rotateX(Math.PI / 2);
    railGlow.position.set(0, 0, -5.2);
    root.add(railGlow);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.48, 2.6), mainMat);
    tail.position.set(0, 0, 5.2);
    root.add(tail);
    [-6.2, 6.2].forEach((x) => {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.8, 3.6), trimMat);
      cap.position.set(x, 0, 5.2);
      root.add(cap);
    });
  } else if (archetype === 'shielded') {
    const hull = new THREE.Mesh(new THREE.ConeGeometry(3.6, 16, 6), mainMat);
    hull.rotateX(-Math.PI / 2);
    hull.scale.set(1.32, 0.52, 1.0);
    root.add(hull);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.54, 8, 24), energyMat);
    ring.rotation.x = Math.PI / 2;
    root.add(ring);
    spinner = ring;
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(8.1, 0.25, 6, 24), trimMat);
    outerRing.rotation.x = Math.PI / 2;
    root.add(outerRing);
    const finL = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.42, 4.2), trimMat);
    finL.position.set(-6.8, 0, 2.2);
    finL.rotation.z = 0.24;
    root.add(finL);
    const finR = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.42, 4.2), trimMat);
    finR.position.set(6.8, 0, 2.2);
    finR.rotation.z = -0.24;
    root.add(finR);

    shieldShell = new THREE.Mesh(
      new THREE.SphereGeometry(10.8, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0xe879f9,
        transparent: true,
        opacity: 0.16,
        wireframe: true,
        depthWrite: false,
      })
    );
    root.add(shieldShell);
  } else if (archetype === 'phantom') {
    const crescentShape = new THREE.Shape();
    crescentShape.moveTo(0, 9.2);
    crescentShape.lineTo(12.0, -5.8);
    crescentShape.lineTo(7.4, -4.4);
    crescentShape.lineTo(2.4, -0.4);
    crescentShape.lineTo(0, 2.2);
    crescentShape.lineTo(-2.4, -0.4);
    crescentShape.lineTo(-7.4, -4.4);
    crescentShape.lineTo(-12.0, -5.8);
    crescentShape.closePath();
    const crescentGeo = new THREE.ExtrudeGeometry(crescentShape, {
      depth: 0.95,
      bevelEnabled: true,
      bevelThickness: 0.28,
      bevelSize: 0.24,
    });
    crescentGeo.rotateX(-Math.PI / 2);
    const wing = new THREE.Mesh(crescentGeo, mainMat);
    wing.position.y = -0.35;
    root.add(wing);
    const bladeStrip = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.26, 0.65), energyMat);
    bladeStrip.position.set(0, 0.18, -2.0);
    root.add(bladeStrip);
    const canopy = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), energyMat);
    canopy.scale.set(0.9, 0.5, 2.0);
    canopy.position.set(0, 0.72, -1.6);
    root.add(canopy);
  } else if (archetype === 'guardian') {
    const citadel = new THREE.Mesh(new THREE.BoxGeometry(17, 7.8, 30), mainMat);
    root.add(citadel);
    const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(11, 3.2, 18), trimMat);
    upperDeck.position.set(0, 5.2, 2);
    root.add(upperDeck);
    const prow = new THREE.Mesh(new THREE.ConeGeometry(8.8, 13.5, 6), trimMat);
    prow.rotateX(-Math.PI / 2);
    prow.position.set(0, 0, -19.5);
    root.add(prow);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(14, 2.2, 5.2), trimMat);
    armL.position.set(-12, 1.4, 0);
    root.add(armL);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(14, 2.2, 5.2), trimMat);
    armR.position.set(12, 1.4, 0);
    root.add(armR);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(14.2, 1.0, 10, 24), energyMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0, 2);
    root.add(ring);
    spinner = ring;

    [-18, 18].forEach((ox, idx) => {
      const pod = new THREE.Group();
      pod.position.set(ox, 2.5, 0);
      const podHull = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.4, 15, 8), trimMat);
      podHull.rotateX(Math.PI / 2);
      pod.add(podHull);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(2.5, 10, 10), energyMat);
      glow.position.set(0, 0, -6.8);
      pod.add(glow);
      root.add(pod);
      if (componentIds[idx]) componentMeshes.set(componentIds[idx], pod);
    });

    shieldShell = new THREE.Mesh(
      new THREE.SphereGeometry(25.5, 18, 12),
      new THREE.MeshBasicMaterial({
        color: 0xd946ef,
        transparent: true,
        opacity: 0.14,
        wireframe: true,
        depthWrite: false,
      })
    );
    root.add(shieldShell);
  } else {
    // BOSS: ARCHON-IX Dreadwing - monumental terraced aerial warship
    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(30, 11.5, 62), mainMat);
    root.add(mainBody);
    // Terraced armored superstructure & command bridge fin
    const superDeck = new THREE.Mesh(new THREE.BoxGeometry(20, 6.2, 34), trimMat);
    superDeck.position.set(0, 8.2, 6);
    root.add(superDeck);
    const dorsalFin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 13, 18), mainMat);
    dorsalFin.position.set(0, 14, 14);
    dorsalFin.rotation.x = -0.25;
    root.add(dorsalFin);
    // Twin armored forward mandibles framing central furnace cannon
    const mandibleGeo = new THREE.BoxGeometry(6.8, 5.4, 28);
    [-10.5, 10.5].forEach((x) => {
      const m = new THREE.Mesh(mandibleGeo, trimMat);
      m.position.set(x, -1.6, -34);
      root.add(m);
      const fangGlow = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 22), energyMat);
      fangGlow.position.set(x > 0 ? x - 3.0 : x + 3.0, -1.6, -33);
      root.add(fangGlow);
    });
    const beak = new THREE.Mesh(new THREE.ConeGeometry(14, 24, 4), trimMat);
    beak.rotateX(-Math.PI / 2);
    beak.rotation.z = Math.PI / 4;
    beak.scale.set(1.1, 0.55, 1);
    beak.position.set(0, -1, -36);
    root.add(beak);
    // Sweeping dreadnought wing bridge + diagonal support spars + furnace vents
    const wingBridge = new THREE.Mesh(new THREE.BoxGeometry(88, 5.0, 24), mainMat);
    wingBridge.position.set(0, 0, 2);
    root.add(wingBridge);
    const sparL = new THREE.Mesh(new THREE.BoxGeometry(34, 2.8, 8), trimMat);
    sparL.position.set(-24, 3.2, -11);
    sparL.rotation.y = 0.42;
    root.add(sparL);
    const sparR = new THREE.Mesh(new THREE.BoxGeometry(34, 2.8, 8), trimMat);
    sparR.position.set(24, 3.2, -11);
    sparR.rotation.y = -0.42;
    root.add(sparR);
    [-42, 42].forEach((x) => {
      const wingtip = new THREE.Mesh(new THREE.BoxGeometry(4.5, 14, 20), trimMat);
      wingtip.position.set(x, 1, 5);
      root.add(wingtip);
    });
    // Twin rear thruster furnace bays
    [-11, 11].forEach((x) => {
      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.8, 8, 10).rotateX(Math.PI / 2), energyMat);
      thruster.position.set(x, 0, 32.5);
      root.add(thruster);
    });

    const bossRing = new THREE.Mesh(new THREE.TorusGeometry(28, 1.8, 10, 36), energyMat);
    bossRing.position.set(0, 5.5, 4);
    bossRing.rotation.x = Math.PI / 2;
    root.add(bossRing);
    spinner = bossRing;

    // Unmistakable glowing weak-point generators
    const compData: Array<{ x: number; y: number; z: number; idx: number }> = [
      { x: -34, y: 2, z: -4, idx: 0 },
      { x: 34, y: 2, z: -4, idx: 1 },
      { x: 0, y: 12, z: 8, idx: 2 },
    ];
    compData.forEach((c) => {
      const grp = new THREE.Group();
      grp.position.set(c.x, c.y, c.z);
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.6, 5.6, 8), trimMat);
      grp.add(housing);
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(6.8, 0.85, 6, 16),
        new THREE.MeshBasicMaterial({ color: 0xfb7185 })
      );
      collar.rotation.x = Math.PI / 2;
      grp.add(collar);
      const genCore = new THREE.Mesh(
        new THREE.SphereGeometry(5.0, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffd166 })
      );
      genCore.position.y = 2.0;
      grp.add(genCore);
      root.add(grp);
      if (componentIds[c.idx]) componentMeshes.set(componentIds[c.idx], grp);
    });

    shieldShell = new THREE.Mesh(
      new THREE.SphereGeometry(48, 22, 14),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.14,
        wireframe: true,
        depthWrite: false,
      })
    );
    root.add(shieldShell);
  }

  return { root, hitMaterials, shieldShell, cloakMaterials, spinner, telegraphLight, componentMeshes };
}

export function buildStructureMesh(st: StructureEntity, tex: ProceduralTexturePack): THREE.Group {
  const grp = new THREE.Group();
  grp.position.set(st.position.x, st.position.y, st.position.z);

  const metalMat = new THREE.MeshStandardMaterial({
    color: st.friendly ? 0x4b5c72 : 0x2a1c38,
    metalness: 0.72,
    roughness: 0.4,
  });

  if (st.kind === 'relay_ring' || st.kind === 'extraction_gate') {
    const col = st.kind === 'extraction_gate' ? 0xf5a524 : 0x22d3ee;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(st.radius * 0.85, 3.2, 10, 32),
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 1.4,
        roughness: 0.25,
      })
    );
    grp.add(ring);
    // Directional chevron arrow notches indicating valid approach side
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(10, 22, 6), metalMat);
      fin.position.set(Math.cos(a) * st.radius * 0.96, Math.sin(a) * st.radius * 0.96, 0);
      fin.rotation.z = a + Math.PI / 2;
      grp.add(fin);
    }
  } else if (st.kind === 'platform') {
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(st.radius, st.radius * 0.85, 18, 12),
      new THREE.MeshStandardMaterial({ map: tex.platformDeck, metalness: 0.55, roughness: 0.48 })
    );
    grp.add(deck);
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(28, 12, 340, 8), metalMat);
    pylon.position.y = -175;
    grp.add(pylon);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 4.5, 72, 6), metalMat);
      spire.position.set(Math.cos(ang) * (st.radius - 16), 36, Math.sin(ang) * (st.radius - 16));
      grp.add(spire);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(5.5, 8, 8), beaconMat);
      lamp.position.set(Math.cos(ang) * (st.radius - 16), 74, Math.sin(ang) * (st.radius - 16));
      grp.add(lamp);
    }
  } else if (st.kind === 'harvester') {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(16, 44, 340, 8), metalMat);
    tower.position.y = -30;
    grp.add(tower);
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(34, 1),
      new THREE.MeshStandardMaterial({
        color: 0xd946ef,
        emissive: 0xd946ef,
        emissiveIntensity: 1.6,
        roughness: 0.12,
      })
    );
    core.position.y = 45;
    grp.add(core);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(58, 3.2, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      ring.position.y = -10 + i * 52;
      ring.rotation.x = Math.PI / 2;
      grp.add(ring);
    }
  } else if (st.kind === 'lift_tower') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(24, 58, 3400, 12), metalMat);
    shaft.position.y = 400;
    grp.add(shaft);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    for (let y = -500; y <= 1300; y += 340) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(115, 7.5, 10, 28), ringMat);
      collar.position.y = y;
      collar.rotation.x = Math.PI / 2;
      grp.add(collar);
    }
  }

  return grp;
}

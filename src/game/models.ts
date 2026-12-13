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
  chineGeo.rotateX(Math.PI / 2);
  const chineR = new THREE.Mesh(chineGeo, darkTrimMat);
  chineR.position.set(0, 0.09, -0.5);
  root.add(chineR);
  const chineL = new THREE.Mesh(chineGeo, darkTrimMat);
  chineL.scale.x = -1;
  chineL.position.set(0, 0.09, -0.5);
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
  const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.048, 6, 16, Math.PI), darkTrimMat);
  canopyFrame.position.set(0, 0.45, -1.65);
  canopyFrame.rotation.x = -0.35;
  root.add(canopyFrame);
  const frontArch = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.036, 6, 14, Math.PI), titaniumMat);
  frontArch.position.set(0, 0.42, -3.55);
  frontArch.rotation.x = -0.58;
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
  wingGeo.rotateX(Math.PI / 2);

  const rightWing = new THREE.Mesh(wingGeo, hullMat);
  rightWing.position.set(0.2, 0.0, -0.4);
  root.add(rightWing);
  const leftWing = new THREE.Mesh(wingGeo, hullMat);
  leftWing.scale.x = -1;
  leftWing.position.set(-0.2, 0.0, -0.4);
  root.add(leftWing);

  // Cyan formation slime lights on wingroots
  const slimeGeo = new THREE.BoxGeometry(0.14, 0.05, 1.35);
  [-1.95, 1.95].forEach((x) => {
    const s = new THREE.Mesh(slimeGeo, cyanGlowMat);
    s.position.set(x, 0.28, -0.6);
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
  canardGeo.rotateX(Math.PI / 2);
  const canardR = new THREE.Mesh(canardGeo, titaniumMat);
  canardR.position.set(0.92, 0.08, -4.45);
  root.add(canardR);
  const canardL = new THREE.Mesh(canardGeo, titaniumMat);
  canardL.scale.x = -1;
  canardL.position.set(-0.92, 0.08, -4.45);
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
  [-3.25, -4.65, 3.25, 4.65].forEach((x) => {
    const pylon = new THREE.Mesh(pylonGeo, darkTrimMat);
    pylon.position.set(x, -0.18, 0.65);
    root.add(pylon);
    mountMissile(x, -0.4, 0.72);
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

  // Streamlined lower angled glareshield / instrument coaming (~33% slimmer vertically)
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.24, 0.66), frameMat);
  dash.position.set(0, -0.62, -0.96);
  dash.rotation.x = 0.2;
  root.add(dash);

  // Crisp metallic MFD bezels framing the 3 live displays
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x263244, metalness: 0.82, roughness: 0.3 });
  const mfdSideBezel = new THREE.BoxGeometry(0.365, 0.275, 0.02);
  const mfdCenterBezel = new THREE.BoxGeometry(0.385, 0.255, 0.02);
  const mfdGeo = new THREE.PlaneGeometry(0.34, 0.25);

  const mfdL = new THREE.Mesh(mfdGeo, new THREE.MeshBasicMaterial({ map: tex.mfdLeft }));
  mfdL.position.set(-0.43, -0.48, -0.66);
  mfdL.rotation.x = -0.28;
  mfdL.rotation.y = 0.16;
  const bzL = new THREE.Mesh(mfdSideBezel, bezelMat);
  bzL.position.z = -0.012;
  mfdL.add(bzL);
  root.add(mfdL);

  const mfdC = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.23), new THREE.MeshBasicMaterial({ map: tex.mfdCenter }));
  mfdC.position.set(0, -0.5, -0.69);
  mfdC.rotation.x = -0.28;
  const bzC = new THREE.Mesh(mfdCenterBezel, bezelMat);
  bzC.position.z = -0.012;
  mfdC.add(bzC);
  root.add(mfdC);

  const mfdR = new THREE.Mesh(mfdGeo, new THREE.MeshBasicMaterial({ map: tex.mfdRight }));
  mfdR.position.set(0.43, -0.48, -0.66);
  mfdR.rotation.x = -0.28;
  mfdR.rotation.y = -0.16;
  const bzR = new THREE.Mesh(mfdSideBezel, bezelMat);
  bzR.position.z = -0.012;
  mfdR.add(bzR);
  root.add(mfdR);

  // Sleek HUD Combiner glass angled cleanly above center coaming
  const hudFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.26, 0.015), trimMat);
  hudFrameL.position.set(-0.26, -0.26, -0.92);
  hudFrameL.rotation.x = -0.34;
  hudFrameL.rotation.z = -0.05;
  root.add(hudFrameL);
  const hudFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.26, 0.015), trimMat);
  hudFrameR.position.set(0.26, -0.26, -0.92);
  hudFrameR.rotation.x = -0.34;
  hudFrameR.rotation.z = 0.05;
  root.add(hudFrameR);
  const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.24), hudGlassMat);
  hudGlass.position.set(0, -0.26, -0.92);
  hudGlass.rotation.x = -0.34;
  root.add(hudGlass);
  const hudBaseBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.02, 0.036), trimMat);
  hudBaseBar.position.set(0, -0.38, -0.87);
  root.add(hudBaseBar);

  // Master Caution warning light bar
  const warningMat = new THREE.MeshStandardMaterial({
    color: 0x3b2210,
    emissive: 0xf5a524,
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });
  const warningLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.03), warningMat);
  warningLight.position.set(0, -0.38, -0.8);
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

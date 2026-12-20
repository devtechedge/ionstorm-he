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
 * Detailed composite VX-9 Wraith Interceptor exterior model (nose points along -Z).
 */
export function buildVX9Wraith(tex: ProceduralTexturePack, isSoftwareGl: boolean): PlayerJetRig {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    map: tex.hullAlbedo,
    bumpMap: tex.hullBump,
    bumpScale: 0.08,
    color: 0xd0d9e4,
    metalness: 0.62,
    roughness: 0.36,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1a222d,
    metalness: 0.72,
    roughness: 0.42,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x9aa8b8,
    metalness: 0.88,
    roughness: 0.22,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf5b868,
    metalness: 0.15,
    roughness: 0.08,
    transparent: true,
    opacity: isSoftwareGl ? 0.52 : 0.62,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });

  const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });

  // Central blended fuselage
  const fuselageGeo = new THREE.CylinderGeometry(0.45, 1.05, 11.2, 8);
  fuselageGeo.rotateX(Math.PI / 2);
  fuselageGeo.scale(1.38, 0.56, 1.0);
  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  root.add(fuselage);

  // Sharp stealth nose cone
  const noseGeo = new THREE.ConeGeometry(0.56, 4.4, 8);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.22, 0.58, 1.0);
  const nose = new THREE.Mesh(noseGeo, darkTrimMat);
  nose.position.set(0, -0.05, -7.4);
  root.add(nose);

  // Dorsal spine & avionics hump
  const spine = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.52, 6.2), hullMat);
  spine.position.set(0, 0.44, 0.9);
  root.add(spine);

  // Tinted amber-gold cockpit canopy
  const canopyGeo = new THREE.SphereGeometry(0.76, 16, 12);
  canopyGeo.scale(0.86, 0.62, 2.55);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.52, -2.5);
  root.add(canopy);

  // Swept cranked-arrow delta wings (extruded)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.8, 1.4);
  wingShape.lineTo(5.8, -2.6);
  wingShape.lineTo(5.9, -3.5);
  wingShape.lineTo(2.4, -3.2);
  wingShape.lineTo(0.8, -3.9);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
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

  // Forward canards
  const canardGeo = new THREE.BoxGeometry(1.9, 0.08, 0.95);
  const canardL = new THREE.Mesh(canardGeo, titaniumMat);
  canardL.position.set(-1.55, 0.05, -4.4);
  canardL.rotation.y = 0.36;
  root.add(canardL);

  const canardR = new THREE.Mesh(canardGeo, titaniumMat);
  canardR.position.set(1.55, 0.05, -4.4);
  canardR.rotation.y = -0.36;
  root.add(canardR);

  // Control surfaces (ailerons + rudders)
  const aileronGeo = new THREE.BoxGeometry(1.85, 0.1, 0.48);
  const leftAileron = new THREE.Mesh(aileronGeo, darkTrimMat);
  leftAileron.position.set(-3.7, -0.02, 2.8);
  root.add(leftAileron);
  const rightAileron = new THREE.Mesh(aileronGeo, darkTrimMat);
  rightAileron.position.set(3.7, -0.02, 2.8);
  root.add(rightAileron);

  // Twin canted vertical stabilizers
  const tailGeo = new THREE.BoxGeometry(0.16, 2.25, 2.35);
  const leftRudder = new THREE.Mesh(tailGeo, hullMat);
  leftRudder.position.set(-1.55, 1.1, 3.85);
  leftRudder.rotation.z = 0.32;
  root.add(leftRudder);

  const rightRudder = new THREE.Mesh(tailGeo, hullMat);
  rightRudder.position.set(1.55, 1.1, 3.85);
  rightRudder.rotation.z = -0.32;
  root.add(rightRudder);

  // Twin side air intakes
  const intakeGeo = new THREE.BoxGeometry(0.95, 0.72, 3.8);
  const intakeL = new THREE.Mesh(intakeGeo, darkTrimMat);
  intakeL.position.set(-1.25, -0.18, -1.8);
  root.add(intakeL);
  const intakeR = new THREE.Mesh(intakeGeo, darkTrimMat);
  intakeR.position.set(1.25, -0.18, -1.8);
  root.add(intakeR);

  // Twin thrust-vectoring exhaust nozzles & afterburner cones
  const nozzleGeo = new THREE.CylinderGeometry(0.46, 0.56, 1.1, 12);
  nozzleGeo.rotateX(Math.PI / 2);
  const burnerGeo = new THREE.ConeGeometry(0.44, 3.6, 10);
  burnerGeo.rotateX(Math.PI / 2);
  const burnerMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const afterburners: THREE.Mesh[] = [];
  [-0.78, 0.78].forEach((x) => {
    const nozzle = new THREE.Mesh(nozzleGeo, titaniumMat);
    nozzle.position.set(x, 0.0, 5.65);
    root.add(nozzle);

    const flame = new THREE.Mesh(burnerGeo, burnerMat.clone());
    flame.position.set(x, 0.0, 7.65);
    root.add(flame);
    afterburners.push(flame);
  });

  // Under-wing missile pylons & cyan nav strips
  const missileGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.2, 8);
  missileGeo.rotateX(Math.PI / 2);
  [-3.2, -4.5, 3.2, 4.5].forEach((x) => {
    const m = new THREE.Mesh(missileGeo, titaniumMat);
    m.position.set(x, -0.35, 0.8);
    root.add(m);
  });
  const wingStripL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.2), cyanGlowMat);
  wingStripL.position.set(-5.85, 0.0, 2.8);
  root.add(wingStripL);
  const wingStripR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.2), cyanGlowMat);
  wingStripR.position.set(5.85, 0.0, 2.8);
  root.add(wingStripR);

  return { root, afterburners, leftAileron, rightAileron, leftRudder, rightRudder };
}

/**
 * First-person VX-9 Wraith cockpit shell attached to the player camera.
 * Keeps center sightline wide open while delivering unmistakable fighter cockpit presence.
 */
export function buildWraithCockpit(tex: ProceduralTexturePack): CockpitRig {
  const root = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x161d27,
    metalness: 0.78,
    roughness: 0.34,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x354254,
    metalness: 0.85,
    roughness: 0.24,
  });

  const noseMat = new THREE.MeshStandardMaterial({
    map: tex.hullAlbedo,
    color: 0x5c6d82,
    metalness: 0.55,
    roughness: 0.44,
  });

  const hudGlassMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x0e7490,
    emissiveIntensity: 0.38,
    transparent: true,
    opacity: 0.12,
    roughness: 0.08,
    metalness: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Forward jet nose visible beyond the canopy glass
  const noseGeo = new THREE.ConeGeometry(0.62, 5.2, 6);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.15, 0.46, 1.0);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, -0.78, -3.5);
  root.add(nose);

  // Subtle nose leading stripe for banking orientation
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.03, 2.8),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.75 })
  );
  stripe.position.set(0, -0.52, -3.1);
  root.add(stripe);

  // Left and right canopy frame struts (curved feel via angled boxes)
  const leftArch = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.45, 0.09), frameMat);
  leftArch.position.set(-0.92, 0.18, -0.82);
  leftArch.rotation.z = -0.36;
  leftArch.rotation.x = 0.28;
  root.add(leftArch);

  const rightArch = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.45, 0.09), frameMat);
  rightArch.position.set(0.92, 0.18, -0.82);
  rightArch.rotation.z = 0.36;
  rightArch.rotation.x = 0.28;
  root.add(rightArch);

  // Upper thin canopy bow
  const topBow = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.09), frameMat);
  topBow.position.set(0, 0.86, -0.56);
  root.add(topBow);

  // Side cockpit rails
  const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 1.8), trimMat);
  leftRail.position.set(-0.98, -0.45, -0.4);
  root.add(leftRail);
  const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 1.8), trimMat);
  rightRail.position.set(0.98, -0.45, -0.4);
  root.add(rightRail);

  // Angled glareshield / instrument coaming
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.36, 0.72), frameMat);
  dash.position.set(0, -0.58, -1.02);
  dash.rotation.x = 0.18;
  root.add(dash);

  // Left, Center, Right glowing MFD displays
  const mfdGeo = new THREE.PlaneGeometry(0.32, 0.24);
  const mfdL = new THREE.Mesh(mfdGeo, new THREE.MeshBasicMaterial({ map: tex.mfdLeft }));
  mfdL.position.set(-0.46, -0.47, -0.68);
  mfdL.rotation.x = -0.32;
  mfdL.rotation.y = 0.16;
  root.add(mfdL);

  const mfdC = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.22), new THREE.MeshBasicMaterial({ map: tex.mfdCenter }));
  mfdC.position.set(0, -0.49, -0.71);
  mfdC.rotation.x = -0.32;
  root.add(mfdC);

  const mfdR = new THREE.Mesh(mfdGeo, new THREE.MeshBasicMaterial({ map: tex.mfdRight }));
  mfdR.position.set(0.46, -0.47, -0.68);
  mfdR.rotation.x = -0.32;
  mfdR.rotation.y = -0.16;
  root.add(mfdR);

  // HUD Combiner glass angled above the center glareshield (sleek fighter bezel)
  const hudFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.28, 0.018), trimMat);
  hudFrameL.position.set(-0.26, -0.25, -0.94);
  hudFrameL.rotation.x = -0.34;
  hudFrameL.rotation.z = -0.06;
  root.add(hudFrameL);
  const hudFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.28, 0.018), trimMat);
  hudFrameR.position.set(0.26, -0.25, -0.94);
  hudFrameR.rotation.x = -0.34;
  hudFrameR.rotation.z = 0.06;
  root.add(hudFrameR);
  const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.26), hudGlassMat);
  hudGlass.position.set(0, -0.25, -0.94);
  hudGlass.rotation.x = -0.34;
  root.add(hudGlass);
  const hudBaseBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.024, 0.04), trimMat);
  hudBaseBar.position.set(0, -0.38, -0.89);
  root.add(hudBaseBar);

  // Master Caution warning light bar
  const warningMat = new THREE.MeshStandardMaterial({
    color: 0x3b2210,
    emissive: 0xf5a524,
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });
  const warningLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.035), warningMat);
  warningLight.position.set(0, -0.38, -0.82);
  root.add(warningLight);

  // Animated control stick (center lower edge)
  const stickPivot = new THREE.Group();
  stickPivot.position.set(0, -0.78, -0.52);
  const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.28, 8), trimMat);
  stickShaft.position.y = 0.14;
  stickPivot.add(stickShaft);
  const stickGrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.06), frameMat);
  stickGrip.position.y = 0.28;
  stickPivot.add(stickGrip);
  root.add(stickPivot);

  // Animated throttle lever (left console)
  const throttleLever = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 0.14), trimMat);
  throttleLever.position.set(-0.68, -0.54, -0.45);
  root.add(throttleLever);

  // Warm canopy specular bounce bar (subtle cyan rail strips)
  const railGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.65 });
  const railGlowL = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.55), railGlowMat);
  railGlowL.position.set(-0.88, -0.37, -0.55);
  root.add(railGlowL);
  const railGlowR = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.55), railGlowMat);
  railGlowR.position.set(0.88, -0.37, -0.55);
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
    color: isFriendly ? 0x8ea4b8 : 0x45355a,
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

  // Telegraph glow node positioned on the front centerline
  const telegraphLight = new THREE.Mesh(
    new THREE.SphereGeometry(archetype === 'boss_archon' ? 6.5 : 1.9, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.0 })
  );
  telegraphLight.position.set(0, 0, archetype === 'boss_archon' ? -24 : -7.5);
  root.add(telegraphLight);

  if (archetype === 'scout') {
    // Sleek tri-blade recon drone
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 0), mainMat);
    core.scale.set(1.2, 0.55, 2.2);
    root.add(core);
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 6.2), trimMat);
      blade.position.set(Math.cos(ang) * 3.8, Math.sin(ang) * 2.2, 0.8);
      blade.rotation.z = ang;
      root.add(blade);
    }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 10), energyMat);
    eye.position.set(0, 0, -4.4);
    root.add(eye);
  } else if (archetype === 'interceptor') {
    // Forward-swept needle delta craft
    const body = new THREE.Mesh(new THREE.ConeGeometry(2.4, 13.5, 6), mainMat);
    body.rotateX(-Math.PI / 2);
    body.scale.set(1.1, 0.45, 1);
    root.add(body);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.28, 3.0), trimMat);
    wingL.position.set(-4.2, 0, 0.6);
    wingL.rotation.y = 0.48;
    root.add(wingL);
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.28, 3.0), trimMat);
    wingR.position.set(4.2, 0, 0.6);
    wingR.rotation.y = -0.48;
    root.add(wingR);
    const thruster = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 1.8, 10), energyMat);
    thruster.rotateX(Math.PI / 2);
    thruster.position.set(0, 0, 6.2);
    root.add(thruster);
  } else if (archetype === 'lance') {
    // Twin-prong long-range rail drone
    const spine = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.8, 13), mainMat);
    root.add(spine);
    const prongL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.1, 16), trimMat);
    prongL.position.set(-2.6, 0, -4.2);
    root.add(prongL);
    const prongR = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.1, 16), trimMat);
    prongR.position.set(2.6, 0, -4.2);
    root.add(prongR);
    const railGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 13, 8), energyMat);
    railGlow.rotateX(Math.PI / 2);
    railGlow.position.set(0, 0, -4.5);
    root.add(railGlow);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.4, 2.2), mainMat);
    tail.position.set(0, 0, 4.8);
    root.add(tail);
  } else if (archetype === 'shielded') {
    // High-speed energy fighter surrounded by a rotating gyro-ring
    const hull = new THREE.Mesh(new THREE.ConeGeometry(3.2, 15, 5), mainMat);
    hull.rotateX(-Math.PI / 2);
    hull.scale.set(1.3, 0.52, 1.0);
    root.add(hull);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.48, 8, 24), energyMat);
    ring.rotation.x = Math.PI / 2;
    root.add(ring);
    spinner = ring;
    const finL = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.35, 3.8), trimMat);
    finL.position.set(-6.4, 0, 2.4);
    finL.rotation.z = 0.25;
    root.add(finL);
    const finR = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.35, 3.8), trimMat);
    finR.position.set(6.4, 0, 2.4);
    finR.rotation.z = -0.25;
    root.add(finR);

    shieldShell = new THREE.Mesh(
      new THREE.SphereGeometry(10.5, 16, 12),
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
    // Crescent stealth wing
    const crescentShape = new THREE.Shape();
    crescentShape.moveTo(0, 8);
    crescentShape.lineTo(10.5, -5);
    crescentShape.lineTo(6.5, -4);
    crescentShape.lineTo(0, 1.5);
    crescentShape.lineTo(-6.5, -4);
    crescentShape.lineTo(-10.5, -5);
    crescentShape.closePath();
    const crescentGeo = new THREE.ExtrudeGeometry(crescentShape, { depth: 1.0, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25 });
    crescentGeo.rotateX(Math.PI / 2);
    const wing = new THREE.Mesh(crescentGeo, mainMat);
    wing.position.y = 0.5;
    root.add(wing);
    const bladeStrip = new THREE.Mesh(new THREE.BoxGeometry(12, 0.28, 0.65), energyMat);
    bladeStrip.position.set(0, 0.15, -1.8);
    root.add(bladeStrip);
  } else if (archetype === 'guardian') {
    // Heavy multi-pod armored gunship
    const citadel = new THREE.Mesh(new THREE.BoxGeometry(16, 7.5, 28), mainMat);
    root.add(citadel);
    const prow = new THREE.Mesh(new THREE.ConeGeometry(8.2, 12, 6), trimMat);
    prow.rotateX(-Math.PI / 2);
    prow.position.set(0, 0, -18);
    root.add(prow);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.9, 10, 24), energyMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0, 2);
    root.add(ring);
    spinner = ring;

    const offsets = [-18, 18];
    offsets.forEach((ox, idx) => {
      const pod = new THREE.Group();
      pod.position.set(ox, 2.5, 0);
      const podHull = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 14, 8), trimMat);
      podHull.rotateX(Math.PI / 2);
      pod.add(podHull);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 10), energyMat);
      glow.position.set(0, 0, -6.5);
      pod.add(glow);
      root.add(pod);
      if (componentIds[idx]) componentMeshes.set(componentIds[idx], pod);
    });

    shieldShell = new THREE.Mesh(
      new THREE.SphereGeometry(25, 18, 12),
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
    // BOSS: ARCHON-IX Dreadwing
    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(28, 11, 56), mainMat);
    root.add(mainBody);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(16, 26, 4), trimMat);
    beak.rotateX(-Math.PI / 2);
    beak.rotation.z = Math.PI / 4;
    beak.scale.set(1.2, 0.55, 1);
    beak.position.set(0, -1, -38);
    root.add(beak);
    const wingBridge = new THREE.Mesh(new THREE.BoxGeometry(82, 4.5, 22), mainMat);
    wingBridge.position.set(0, 0, 2);
    root.add(wingBridge);

    // Massive dorsal rotating energy ring
    const bossRing = new THREE.Mesh(new THREE.TorusGeometry(26, 1.5, 10, 32), energyMat);
    bossRing.position.set(0, 5, 4);
    bossRing.rotation.x = Math.PI / 2;
    root.add(bossRing);
    spinner = bossRing;

    // 3 Targetable destructible components matching ai.ts offsets
    const compData: Array<{ x: number; y: number; z: number; idx: number }> = [
      { x: -34, y: 2, z: -4, idx: 0 },
      { x: 34, y: 2, z: -4, idx: 1 },
      { x: 0, y: 12, z: 8, idx: 2 },
    ];
    compData.forEach((c) => {
      const grp = new THREE.Group();
      grp.position.set(c.x, c.y, c.z);
      const genHull = new THREE.Mesh(new THREE.OctahedronGeometry(7.2, 0), trimMat);
      grp.add(genHull);
      const genCore = new THREE.Mesh(
        new THREE.SphereGeometry(4.6, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      grp.add(genCore);
      root.add(grp);
      if (componentIds[c.idx]) componentMeshes.set(componentIds[c.idx], grp);
    });

    shieldShell = new THREE.Mesh(
      new THREE.SphereGeometry(46, 20, 14),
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
    // Outer segmented braces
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
    // Corner beacon spires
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
    // Monumental orbital lift spire stretching from cloud sea far into cobalt sky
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

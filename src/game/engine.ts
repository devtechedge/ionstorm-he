import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { assignAttackTokens, createEnemyEntity, ENEMY_SPECS, stepEnemyAI } from './ai';
import { SoundEngine } from './audio';
import {
  clamp,
  createInitialAircraftState,
  DEFAULT_FLIGHT_PARAMS,
  getAircraftForward,
  getAircraftRight,
  getAircraftUp,
  inverseRotateVecByQuat,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  stepFlightPhysics,
  vecDot,
  vecNormalize,
} from './flight';
import { FlightInputHub } from './input';
import { createSeededRng, getMissionById, MISSIONS } from './missions';
import {
  buildEnemyMesh,
  buildStructureMesh,
  buildVX9Wraith,
  buildWraithCockpit,
  type CockpitRig,
  type EnemyMeshRig,
  type PlayerJetRig,
} from './models';
import { computeEffectiveStats, computeMedal } from './profile';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import type {
  AircraftState,
  CameraMode,
  DebriefSummary,
  Difficulty,
  EnemyArchetype,
  EnemyEntity,
  FlareEntity,
  GameModeState,
  HazardZone,
  HudProjection,
  HudSnapshot,
  MissileEntity,
  MissionDef,
  MissionId,
  MissionRuntimeObjective,
  PilotProfile,
  ProjectileEntity,
  QualityPreset,
  RadarContact,
  StructureEntity,
  Vec3,
  VitalState,
  WeaponState,
} from './types';
import {
  applyDirectionalDamage,
  computeLeadPoint,
  createInitialWeaponState,
  segmentPointDistanceSq,
  stepMissileGuidance,
  updateMissileLock,
  updateWeaponCooldowns,
  WEAPON_SPECS,
} from './weapons';

const FIXED_DT = 1 / 60;
const MAX_PROJECTILES = 140;
const MAX_MISSILES = 24;
const MAX_FLARES = 20;
const MAX_PARTICLES = 260;

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

interface MoodPalette {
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
}

const MOOD_PALETTES: Record<MissionDef['environmentMood'], MoodPalette> = {
  amber_dawn: {
    zenith: 0x10284c,
    mid: 0x265c91,
    horizon: 0xe6a667,
    sunColor: 0xffd89e,
    sunDir: [0.58, 0.22, -0.78],
    fogColor: 0x8ea2ba,
    fogDensity: 0.00028,
    hemiSky: 0x8ec1ef,
    hemiGround: 0x735b49,
    cloudTint: 0xede7e1,
  },
  cobalt_squall: {
    zenith: 0x0b1a33,
    mid: 0x1d3f6b,
    horizon: 0x5c82a8,
    sunColor: 0xd0e2f7,
    sunDir: [-0.45, 0.36, -0.82],
    fogColor: 0x3b587a,
    fogDensity: 0.00038,
    hemiSky: 0x7aa4d6,
    hemiGround: 0x2c3c52,
    cloudTint: 0xaabed4,
  },
  ion_dusk: {
    zenith: 0x17143a,
    mid: 0x353273,
    horizon: 0xb36b8e,
    sunColor: 0xffbc96,
    sunDir: [0.68, 0.18, -0.7],
    fogColor: 0x564d80,
    fogDensity: 0.00034,
    hemiSky: 0x928ad9,
    hemiGround: 0x453552,
    cloudTint: 0xd1c4db,
  },
  black_zenith: {
    zenith: 0x0a1329,
    mid: 0x1b2d56,
    horizon: 0x6f4b82,
    sunColor: 0xfde2b8,
    sunDir: [-0.32, 0.22, -0.92],
    fogColor: 0x31385e,
    fogDensity: 0.0003,
    hemiSky: 0x7082c4,
    hemiGround: 0x2d2642,
    cloudTint: 0x9ca5c4,
  },
};

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (summary: DebriefSummary, creditsEarned: number) => void;
  onWebglStatus: (lost: boolean, unavailable: boolean) => void;
  onPauseRequest: () => void;
  onCameraCycle: (mode: CameraMode) => void;
  onMuteToggle: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class IonstormEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public input: FlightInputHub;
  private audio: SoundEngine;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTexturePack;
  private isSoftwareGl = false;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private skyMat!: THREE.ShaderMaterial;
  private cloudMesh!: THREE.InstancedMesh;
  private playerRig!: PlayerJetRig;
  private cockpitRig!: CockpitRig;
  private enemyGroup = new THREE.Group();
  private structureGroup = new THREE.Group();
  private lightningGroup = new THREE.Group();

  private projInstanced!: THREE.InstancedMesh;
  private missileGroup = new THREE.Group();
  private flareGroup = new THREE.Group();
  private particleInstanced!: THREE.InstancedMesh;

  private enemyRigs = new Map<string, EnemyMeshRig>();
  private missileMeshes = new Map<number, THREE.Mesh>();
  private flareMeshes = new Map<number, THREE.Mesh>();
  private structureMeshes = new Map<string, THREE.Group>();
  private hazardMeshes = new Map<string, THREE.Group>();
  private lightningBolts: Array<{ line: THREE.Line; timer: number }> = [];

  // Reusable math scratch objects (zero GC per frame)
  private _mat4 = new THREE.Matrix4();
  private _vec3 = new THREE.Vector3();
  private _vec3b = new THREE.Vector3();
  private _vec3c = new THREE.Vector3();
  private _quat = new THREE.Quaternion();
  private _scale = new THREE.Vector3();
  private _color = new THREE.Color();

  // Game loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private accumulator = 0;
  private simTime = 0;
  private hitstopTimer = 0;
  private hudEmitTimer = 0;
  private shakeTrauma = 0;
  private titleOrbitAngle = 0;
  private titleCameraSnapped = false;
  private camPosCurrent = new THREE.Vector3(14, 624, 404);
  private camQuatCurrent = new THREE.Quaternion();
  private replayAngle = 0;

  // Game state
  private mode: GameModeState = 'title';
  private profile: PilotProfile;
  private activeMission: MissionDef = MISSIONS[0];
  private rng = createSeededRng(104729);
  private aircraft: AircraftState = createInitialAircraftState();
  private weapons: WeaponState = createInitialWeaponState();
  private vitals: VitalState = {
    hull: 100,
    maxHull: 100,
    shield: 100,
    maxShield: 100,
    shieldRegenDelay: 0,
    hitFlashTimer: 0,
    damageDirection: null,
    damageFlashTimer: 0,
    alive: true,
  };

  private enemies: EnemyEntity[] = [];
  private structures: StructureEntity[] = [];
  private hazards: HazardZone[] = [];
  private objectives: MissionRuntimeObjective[] = [];
  private projectiles: ProjectileEntity[] = [];
  private missiles: MissileEntity[] = [];
  private flares: FlareEntity[] = [];
  private particles: ParticleSlot[] = [];
  private nextEntityId = 1;
  private nextProjIndex = 0;
  private nextParticleIndex = 0;

  private selectedTargetId: string | null = null;
  private firedWaves = new Set<string>();
  private passedRings = new Set<string>();
  private score = 0;
  private kills = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private damageTaken = 0;
  private elapsedMissionSec = 0;
  private hitMarkerTimer = 0;
  private killBanner: string | null = null;
  private killBannerTimer = 0;
  private radioMessage: string | null = null;
  private radioTimer = 0;
  private defeatDelayTimer = -1;
  private inStormHazard = false;

  private resizeObserver: ResizeObserver | null = null;
  private width = 1280;
  private height = 720;

  constructor(container: HTMLElement, initialProfile: PilotProfile, callbacks: EngineCallbacks) {
    this.container = container;
    this.profile = initialProfile;
    this.callbacks = callbacks;
    this.input = new FlightInputHub();
    this.audio = new SoundEngine();
    this.audio.setConfig(
      initialProfile.settings.audioVolume,
      initialProfile.settings.muted,
      initialProfile.settings.musicEnabled
    );

    this.input.onPauseToggle = () => {
      if (this.mode === 'playing' || this.mode === 'paused') {
        this.callbacks.onPauseRequest();
      }
    };
    this.input.onCameraCycle = () => {
      const order: CameraMode[] = ['cockpit', 'chase', 'wing', 'tactical', 'replay'];
      const curIdx = order.indexOf(this.profile.settings.cameraMode);
      const next = order[(curIdx + 1) % order.length];
      this.callbacks.onCameraCycle(next);
    };
    this.input.onMuteToggle = () => this.callbacks.onMuteToggle();

    this.initPools();
    const ok = this.initRenderer();
    if (!ok) {
      this.callbacks.onWebglStatus(false, true);
      return;
    }

    this.loadMissionWorld(this.activeMission, true);
    this.input.attach();
    this.lastTimeMs = performance.now();
    this.startLoop();
  }

  private initPools(): void {
    this.projectiles = Array.from({ length: MAX_PROJECTILES }, (_, i) => ({
      active: false,
      id: i,
      kind: 'cannon',
      ownerId: '',
      friendly: true,
      position: { x: 0, y: 0, z: 0 },
      prevPosition: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      damage: 0,
      shieldMultiplier: 1,
      life: 0,
      maxLife: 1,
      radius: 2,
    }));

    this.missiles = Array.from({ length: MAX_MISSILES }, (_, i) => ({
      active: false,
      id: i,
      ownerId: '',
      friendly: true,
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 },
      speed: 0,
      maxSpeed: 400,
      turnRate: 2.2,
      targetId: null,
      spoofedByFlareId: null,
      damage: 70,
      life: 0,
      maxLife: 6,
      seekerFovCos: 0.4,
      proximityRadius: 14,
      trailTimer: 0,
    }));

    this.flares = Array.from({ length: MAX_FLARES }, (_, i) => ({
      active: false,
      id: i,
      friendly: true,
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      life: 0,
      maxLife: 4,
      heatSignature: 1,
    }));

    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 1,
      scale: 1,
      color: new THREE.Color(0xffffff),
    }));
  }

  private initRenderer(): boolean {
    try {
      this.isSoftwareGl = detectSoftwareGl();
      this.width = Math.max(320, this.container.clientWidth || window.innerWidth);
      this.height = Math.max(240, this.container.clientHeight || window.innerHeight);

      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      this.applyQualityPreset(this.profile.settings.quality);
      this.renderer.setSize(this.width, this.height);

      const canvas = this.renderer.domElement;
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.setAttribute('data-testid', 'flight-canvas');
      canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
      this.container.appendChild(canvas);

      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0x6f7f99, 0.00032);

      // Zero-dependency procedural PBR environment reflections
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();

      this.camera = new THREE.PerspectiveCamera(68, this.width / this.height, 0.15, 7500);
      this.scene.add(this.camera);

      this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

      // Sky gradient dome
      this.skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uZenith: { value: new THREE.Color(0x0b1a33) },
          uMid: { value: new THREE.Color(0x1c446e) },
          uHorizon: { value: new THREE.Color(0xd99b5e) },
          uSunDir: { value: new THREE.Vector3(0.62, 0.24, -0.74).normalize() },
          uSunColor: { value: new THREE.Color(0xffd292) },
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
          uniform vec3 uZenith;
          uniform vec3 uMid;
          uniform vec3 uHorizon;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          varying vec3 vWorldPos;
          void main() {
            vec3 dir = normalize(vWorldPos);
            float h = clamp(dir.y, -0.25, 1.0);
            vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.28, h));
            col = mix(col, uZenith, smoothstep(0.24, 0.85, h));
            float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
            col += uSunColor * (pow(sunDot, 18.0) * 0.35 + pow(sunDot, 180.0) * 1.4);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const skyDome = new THREE.Mesh(new THREE.SphereGeometry(5600, 24, 16), this.skyMat);
      this.scene.add(skyDome);

      // Warm/cool lighting rig
      this.hemiLight = new THREE.HemisphereLight(0x6ba5d8, 0x5c4738, 1.05);
      this.scene.add(this.hemiLight);
      this.sunLight = new THREE.DirectionalLight(0xffd292, 2.3);
      this.sunLight.position.set(1600, 900, -1800);
      this.scene.add(this.sunLight);
      const rimLight = new THREE.DirectionalLight(0x22d3ee, 0.75);
      rimLight.position.set(-900, 350, 900);
      this.scene.add(rimLight);

      // Cloud deck ocean + towering cumulonimbus clusters (InstancedMesh)
      this.buildCloudOcean();

      // Distant orbital ring silhouette framing the Veyra Expanse horizon
      const orbitalRing = new THREE.Mesh(
        new THREE.TorusGeometry(3900, 22, 8, 64),
        new THREE.MeshBasicMaterial({ color: 0x1a2840, transparent: true, opacity: 0.48 })
      );
      orbitalRing.position.set(0, 1400, -200);
      orbitalRing.rotation.x = Math.PI * 0.44;
      orbitalRing.rotation.z = 0.22;
      this.scene.add(orbitalRing);

      // Monumental distant orbital lift tether spire on the northern horizon
      const horizonLift = new THREE.Group();
      const tetherMat = new THREE.MeshStandardMaterial({
        color: 0x1d2b44,
        roughness: 0.65,
        metalness: 0.6,
      });
      const spine = new THREE.Mesh(new THREE.CylinderGeometry(18, 42, 3400, 10), tetherMat);
      spine.position.set(0, 1680, 0);
      horizonLift.add(spine);
      const collarMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.45 });
      for (const h of [620, 1080, 1620]) {
        const collar = new THREE.Mesh(new THREE.TorusGeometry(68, 4.5, 6, 20), collarMat);
        collar.rotation.x = Math.PI / 2;
        collar.position.y = h;
        horizonLift.add(collar);
      }
      horizonLift.position.set(-480, 0, -2650);
      this.scene.add(horizonLift);

      // Player exterior jet & cockpit interior
      this.playerRig = buildVX9Wraith(this.textures, this.isSoftwareGl);
      this.scene.add(this.playerRig.root);
      this.cockpitRig = buildWraithCockpit(this.textures);
      this.camera.add(this.cockpitRig.root);
      this.cockpitRig.root.visible = false;

      // Dynamic groups
      this.scene.add(this.enemyGroup);
      this.scene.add(this.structureGroup);
      this.scene.add(this.lightningGroup);
      this.scene.add(this.missileGroup);
      this.scene.add(this.flareGroup);

      // Instanced projectile tracers
      const projGeo = new THREE.BoxGeometry(0.55, 0.55, 16);
      const projMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.projInstanced = new THREE.InstancedMesh(projGeo, projMat, MAX_PROJECTILES);
      this.projInstanced.frustumCulled = false;
      this.projInstanced.count = 0;
      this.scene.add(this.projInstanced);

      // Instanced particles (sparks, contrails, debris, explosions)
      const partGeo = new THREE.IcosahedronGeometry(1.6, 0);
      const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
      this.particleInstanced = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
      this.particleInstanced.frustumCulled = false;
      this.particleInstanced.count = 0;
      this.scene.add(this.particleInstanced);

      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }

      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
      return true;
    } catch {
      return false;
    }
  }

  private buildCloudOcean(): void {
    // Low sunlit cloud deck blanket plane below combat zone
    const seaGeo = new THREE.PlaneGeometry(12000, 12000, 1, 1);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0xc2d0e2,
      roughness: 0.94,
      metalness: 0.02,
    });
    const cloudSea = new THREE.Mesh(seaGeo, seaMat);
    cloudSea.position.y = 42;
    this.scene.add(cloudSea);

    // Wide billowing layered cumulonimbus clusters (smooth overlapping spheres)
    const clusterCount = 46;
    const puffsPerCluster = 4;
    const count = clusterCount * puffsPerCluster;
    const puffGeo = new THREE.SphereGeometry(1, 14, 10);
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xf0e9e0,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.92,
    });
    this.cloudMesh = new THREE.InstancedMesh(puffGeo, puffMat, count);
    const rng = createSeededRng(424242);
    let idx = 0;
    for (let c = 0; c < clusterCount; c++) {
      const ang = rng() * Math.PI * 2;
      const dist = c < 14 ? 420 + rng() * 1150 : 1250 + rng() * 2500;
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist - 650;
      const isAnvil = c % 4 === 0;
      const baseY = isAnvil ? 105 + rng() * 110 : 55 + rng() * 85;
      const baseScale = isAnvil ? 155 + rng() * 95 : 130 + rng() * 115;

      for (let p = 0; p < puffsPerCluster; p++) {
        const isCrown = p === puffsPerCluster - 1 && isAnvil;
        const ox = p === 0 ? 0 : (rng() - 0.5) * baseScale * 1.45;
        const oz = p === 0 ? 0 : (rng() - 0.5) * baseScale * 1.25;
        const oy = isCrown
          ? baseScale * 0.58
          : p === 0
            ? 0
            : (0.18 + rng() * 0.25) * baseScale;
        const sx = (isCrown ? 1.15 : 1.0 + rng() * 0.55) * baseScale * (p === 0 ? 1.45 : 0.95);
        const sz = (isCrown ? 1.0 : 0.9 + rng() * 0.5) * baseScale * (p === 0 ? 1.25 : 0.9);
        const sy = (isCrown ? 0.42 : 0.3 + rng() * 0.16) * baseScale;

        this._vec3.set(cx + ox, baseY + oy, cz + oz);
        this._quat.setFromEuler(new THREE.Euler(0, rng() * Math.PI, 0));
        this._scale.set(sx, sy, sz);
        this._mat4.compose(this._vec3, this._quat, this._scale);
        this.cloudMesh.setMatrixAt(idx, this._mat4);

        // Warm lit crowns, cooler cobalt-slate underbellies
        const hShade = clamp((oy / Math.max(1, baseScale)) * 0.5 + 0.55, 0.72, 1.0);
        this._color.setRGB(
          hShade * (0.98 + rng() * 0.04),
          hShade * (0.96 + rng() * 0.03),
          Math.min(1, hShade * (isCrown ? 0.95 : 1.04))
        );
        this.cloudMesh.setColorAt(idx, this._color);
        idx++;
      }
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
    if (this.cloudMesh.instanceColor) this.cloudMesh.instanceColor.needsUpdate = true;
    this.cloudMesh.computeBoundingSphere();
    this.scene.add(this.cloudMesh);
  }

  private applyMood(mood: MissionDef['environmentMood']): void {
    const p = MOOD_PALETTES[mood];
    this.skyMat.uniforms.uZenith.value.setHex(p.zenith);
    this.skyMat.uniforms.uMid.value.setHex(p.mid);
    this.skyMat.uniforms.uHorizon.value.setHex(p.horizon);
    this.skyMat.uniforms.uSunColor.value.setHex(p.sunColor);
    this.skyMat.uniforms.uSunDir.value.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.position.set(p.sunDir[0] * 2400, p.sunDir[1] * 2400, p.sunDir[2] * 2400);
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(p.fogColor);
      this.scene.fog.density = p.fogDensity;
    }
    (this.cloudMesh.material as THREE.MeshStandardMaterial).color.setHex(p.cloudTint);
  }

  public applyQualityPreset(preset: QualityPreset): void {
    if (!this.renderer) return;
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    if (preset === 'performance') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
      this.renderer.shadowMap.enabled = false;
    } else if (preset === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = false;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2.0));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
  }

  public syncProfile(profile: PilotProfile): void {
    const qualityChanged = this.profile.settings.quality !== profile.settings.quality;
    this.profile = profile;
    this.audio.setConfig(profile.settings.audioVolume, profile.settings.muted, profile.settings.musicEnabled);
    if (qualityChanged) this.applyQualityPreset(profile.settings.quality);
  }

  public setMode(mode: GameModeState): void {
    this.mode = mode;
    if (mode === 'paused' || mode === 'title' || mode === 'gameover') {
      this.input.clearAll();
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public startMission(missionId: MissionId): void {
    this.audio.unlock();
    const mission = getMissionById(missionId);
    this.activeMission = mission;
    this.loadMissionWorld(mission, false);
    this.mode = 'playing';
    this.input.clearAll();
    this.emitHud();
  }

  public previewMission(missionId: MissionId): void {
    const mission = getMissionById(missionId);
    this.activeMission = mission;
    this.loadMissionWorld(mission, true);
  }

  private clearDynamicMeshes(): void {
    this.enemyRigs.forEach((rig) => this.enemyGroup.remove(rig.root));
    this.enemyRigs.clear();
    this.structureMeshes.forEach((m) => this.structureGroup.remove(m));
    this.structureMeshes.clear();
    this.hazardMeshes.forEach((m) => this.structureGroup.remove(m));
    this.hazardMeshes.clear();
    this.missileMeshes.forEach((m) => this.missileGroup.remove(m));
    this.missileMeshes.clear();
    this.flareMeshes.forEach((m) => this.flareGroup.remove(m));
    this.flareMeshes.clear();
    this.lightningBolts.forEach((b) => this.lightningGroup.remove(b.line));
    this.lightningBolts = [];
  }

  private loadMissionWorld(mission: MissionDef, isTitlePreview: boolean): void {
    this.clearDynamicMeshes();
    this.applyMood(mission.environmentMood);
    this.rng = createSeededRng(mission.seed);

    const eff = computeEffectiveStats(this.profile);
    this.aircraft = createInitialAircraftState(
      mission.startingAltitude,
      mission.startingSpeed,
      0,
      { x: 0, y: mission.startingAltitude, z: 420 }
    );
    this.weapons = createInitialWeaponState(eff.maxMissiles, eff.maxFlares);
    this.vitals = {
      hull: Math.round(100 * eff.hullMult),
      maxHull: Math.round(100 * eff.hullMult),
      shield: Math.round(100 * eff.shieldMult),
      maxShield: Math.round(100 * eff.shieldMult),
      shieldRegenDelay: 0,
      hitFlashTimer: 0,
      damageDirection: null,
      damageFlashTimer: 0,
      alive: true,
    };

    this.enemies = [];
    this.selectedTargetId = null;
    this.firedWaves.clear();
    this.passedRings.clear();
    this.score = 0;
    this.kills = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.damageTaken = 0;
    this.elapsedMissionSec = 0;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.defeatDelayTimer = -1;
    this.killBanner = null;
    this.killBannerTimer = 0;
    this.radioMessage = null;
    this.radioTimer = 0;
    this.projectiles.forEach((p) => (p.active = false));
    this.missiles.forEach((m) => (m.active = false));
    this.flares.forEach((f) => (f.active = false));
    this.particles.forEach((p) => (p.active = false));

    this.objectives = mission.objectives.map((o) => ({
      ...o,
      progress: 0,
      completed: false,
      failed: false,
    }));

    this.structures = mission.structures.map((s) => ({
      ...s,
      destroyed: false,
      active: s.kind !== 'extraction_gate',
    }));
    this.structures.forEach((st) => {
      const m = buildStructureMesh(st, this.textures);
      m.visible = st.active || st.kind === 'extraction_gate';
      this.structureGroup.add(m);
      this.structureMeshes.set(st.id, m);
    });

    this.hazards = mission.hazards.map((h) => ({
      ...h,
      pulseTimer: 2 + this.rng() * 4,
      activeFlash: 0,
    }));
    this.hazards.forEach((hz) => {
      const grp = new THREE.Group();
      grp.position.set(hz.position.x, hz.position.y, hz.position.z);
      const col = hz.kind === 'ion_cloud' ? 0xa855f7 : 0x38bdf8;
      // Stacked atmospheric energy rings + soft wisps instead of a flat vertical cylinder
      const offsets = [-hz.height * 0.26, 0, hz.height * 0.26];
      offsets.forEach((oy, idx) => {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(hz.radius * (idx === 1 ? 0.92 : 0.72), 4.5, 8, 36),
          new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: idx === 1 ? 0.22 : 0.14,
            depthWrite: false,
          })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = oy;
        grp.add(ring);
      });
      const wispGeo = new THREE.SphereGeometry(hz.radius * 0.58, 12, 8);
      const wisp = new THREE.Mesh(
        wispGeo,
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.045,
          depthWrite: false,
        })
      );
      wisp.scale.set(1.2, 0.5, 1.2);
      grp.add(wisp);
      this.structureGroup.add(grp);
      this.hazardMeshes.set(hz.id, grp);
    });

    // Sync initial visual position of player jet
    this.playerRig.root.position.set(this.aircraft.position.x, this.aircraft.position.y, this.aircraft.position.z);
    this.playerRig.root.quaternion.set(
      this.aircraft.quaternion.x,
      this.aircraft.quaternion.y,
      this.aircraft.quaternion.z,
      this.aircraft.quaternion.w
    );

    if (isTitlePreview) {
      this.titleCameraSnapped = false;
      this.titleOrbitAngle = 0;
      // Spawn patrolling showcase formation framed across the northern sky
      this.spawnSingleEnemy('scout', 'VSP-01', { x: -120, y: 635, z: 120 }, 0, false, false);
      this.spawnSingleEnemy('interceptor', 'KST-02', { x: 185, y: 610, z: -40 }, 1, false, false);
      this.spawnSingleEnemy('shielded', 'AEG-03', { x: -240, y: 655, z: -220 }, 2, false, false);
      this.updateCamera(FIXED_DT);
    } else {
      this.evaluateWaves();
    }
  }

  private getDifficultyMult(diff: Difficulty): number {
    if (diff === 'ace') return 1.25;
    if (diff === 'apex') return 1.55;
    return 1.0;
  }

  private spawnSingleEnemy(
    archetype: EnemyArchetype,
    callsign: string,
    pos: Vec3,
    seedOffset: number,
    isFriendly: boolean,
    isObjectiveTarget: boolean
  ): void {
    const id = `ent_${this.nextEntityId++}`;
    const entity = createEnemyEntity(
      id,
      callsign,
      archetype,
      pos,
      this.getDifficultyMult(this.profile.settings.difficulty),
      seedOffset,
      isFriendly,
      isObjectiveTarget
    );
    this.enemies.push(entity);
    const rig = buildEnemyMesh(
      archetype,
      this.textures,
      isFriendly,
      entity.components.map((c) => c.id)
    );
    rig.root.position.set(pos.x, pos.y, pos.z);
    this.enemyGroup.add(rig.root);
    this.enemyRigs.set(id, rig);

    if (!isFriendly && !this.selectedTargetId) {
      this.selectedTargetId = id;
    }
  }

  private evaluateWaves(): void {
    for (const wave of this.activeMission.waves) {
      if (this.firedWaves.has(wave.id)) continue;
      let fire = false;
      if (wave.trigger === 'start') fire = true;
      if (wave.trigger === 'time' && this.elapsedMissionSec >= wave.triggerValue) fire = true;
      if (wave.trigger === 'kills' && this.kills >= wave.triggerValue) fire = true;

      if (fire) {
        this.firedWaves.add(wave.id);
        this.radioMessage = wave.announcement;
        this.radioTimer = 5.5;
        const fwd = getAircraftForward(this.aircraft.quaternion);
        const right = getAircraftRight(this.aircraft.quaternion);
        let idx = 0;
        for (const group of wave.enemies) {
          for (let i = 0; i < group.count; i++) {
            const angle = this.rng() * Math.PI * 2;
            const spread = (i === 0 ? 0.25 : 0.7 + this.rng() * 0.4) * group.spreadRadius;
            const dist = group.distanceAhead;
            const spawnPos: Vec3 = {
              x: this.aircraft.position.x + fwd.x * dist + right.x * Math.cos(angle) * spread,
              y: clamp(this.aircraft.position.y + group.altitudeOffset + (this.rng() - 0.5) * 60, 260, 1650),
              z: this.aircraft.position.z + fwd.z * dist + right.z * Math.cos(angle) * spread,
            };
            const callsign = `${group.callsignPrefix}-${i + 1}`;
            this.spawnSingleEnemy(
              group.archetype,
              callsign,
              spawnPos,
              idx++,
              Boolean(group.isFriendly),
              Boolean(group.isObjectiveTarget)
            );
          }
        }
      }
    }
  }

  private spawnProjectile(
    ownerId: string,
    friendly: boolean,
    kind: ProjectileEntity['kind'],
    pos: Vec3,
    vel: Vec3,
    damage: number,
    shieldMult: number,
    maxLife: number,
    radius: number
  ): void {
    const slot = this.projectiles[this.nextProjIndex % MAX_PROJECTILES];
    this.nextProjIndex = (this.nextProjIndex + 1) % MAX_PROJECTILES;
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.kind = kind;
    slot.ownerId = ownerId;
    slot.friendly = friendly;
    slot.position.x = pos.x;
    slot.position.y = pos.y;
    slot.position.z = pos.z;
    slot.prevPosition.x = pos.x;
    slot.prevPosition.y = pos.y;
    slot.prevPosition.z = pos.z;
    slot.velocity.x = vel.x;
    slot.velocity.y = vel.y;
    slot.velocity.z = vel.z;
    slot.damage = damage;
    slot.shieldMultiplier = shieldMult;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.radius = radius;
  }

  private spawnMissile(
    ownerId: string,
    friendly: boolean,
    pos: Vec3,
    quat: { x: number; y: number; z: number; w: number },
    initialSpeed: number,
    targetId: string | null
  ): void {
    const slot = this.missiles.find((m) => !m.active);
    if (!slot) return;
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.ownerId = ownerId;
    slot.friendly = friendly;
    slot.position = { ...pos };
    slot.quaternion = { ...quat };
    const fwd = getAircraftForward(quat);
    slot.speed = initialSpeed;
    slot.maxSpeed = friendly ? WEAPON_SPECS.missile.maxSpeed : 265;
    slot.turnRate = friendly ? WEAPON_SPECS.missile.turnRate : 1.48;
    slot.velocity = { x: fwd.x * initialSpeed, y: fwd.y * initialSpeed, z: fwd.z * initialSpeed };
    slot.targetId = targetId;
    slot.spoofedByFlareId = null;
    slot.damage = friendly ? WEAPON_SPECS.missile.damage : 24;
    slot.life = 0;
    slot.maxLife = friendly ? WEAPON_SPECS.missile.maxLife : 5.4;
    slot.seekerFovCos = friendly ? 0.35 : 0.45;
    slot.proximityRadius = friendly ? WEAPON_SPECS.missile.proximityRadius : 16;
    slot.trailTimer = 0;

    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.55, 5.2, 6).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: friendly ? 0x22d3ee : 0xf43f5e })
    );
    mesh.position.set(pos.x, pos.y, pos.z);
    this.missileGroup.add(mesh);
    this.missileMeshes.set(slot.id, mesh);
  }

  private spawnFlare(friendly: boolean, pos: Vec3, baseVel: Vec3): void {
    const slot = this.flares.find((f) => !f.active);
    if (!slot) return;
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.friendly = friendly;
    slot.position = { ...pos };
    slot.velocity = {
      x: baseVel.x * 0.4 + (this.rng() - 0.5) * 65,
      y: baseVel.y * 0.25 - 18 - this.rng() * 14,
      z: baseVel.z * 0.4 + (this.rng() - 0.5) * 65,
    };
    slot.life = 0;
    slot.maxLife = WEAPON_SPECS.flare.maxLife;
    slot.heatSignature = 1;

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    mesh.position.set(pos.x, pos.y, pos.z);
    this.flareGroup.add(mesh);
    this.flareMeshes.set(slot.id, mesh);
  }

  private spawnBurst(pos: Vec3, count: number, colorHex: number, speed: number, scale = 1.6): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.nextParticleIndex % MAX_PARTICLES];
      this.nextParticleIndex = (this.nextParticleIndex + 1) % MAX_PARTICLES;
      p.active = true;
      p.pos.set(pos.x, pos.y, pos.z);
      p.vel.set(
        (Math.random() - 0.5) * speed,
        (Math.random() - 0.5) * speed,
        (Math.random() - 0.5) * speed
      );
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.45;
      p.scale = scale * (0.65 + Math.random() * 0.9);
      p.color.setHex(colorHex);
    }
  }

  private spawnLightningBolt(origin: Vec3): void {
    const pts: THREE.Vector3[] = [];
    let x = origin.x;
    let z = origin.z;
    for (let i = 0; i <= 7; i++) {
      const y = 1150 - i * 165;
      if (i > 0 && i < 7) {
        x += (this.rng() - 0.5) * 90;
        z += (this.rng() - 0.5) * 90;
      }
      pts.push(new THREE.Vector3(x, y, z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0xd9f9ff, transparent: true, opacity: 0.95 });
    const line = new THREE.Line(geo, mat);
    this.lightningGroup.add(line);
    this.lightningBolts.push({ line, timer: 0.28 });
    this.audio.playThunder();
  }

  private triggerHaptic(pattern: number | number[]): void {
    if (!this.profile.settings.hapticsEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore blocked vibrate
      }
    }
  }

  private cycleTarget(): void {
    const hostiles = this.enemies
      .filter((e) => !e.isFriendly && e.koTimer <= 0 && !e.cloakActive)
      .sort((a, b) => {
        const da = Math.hypot(a.position.x - this.aircraft.position.x, a.position.z - this.aircraft.position.z);
        const db = Math.hypot(b.position.x - this.aircraft.position.x, b.position.z - this.aircraft.position.z);
        return da - db;
      });
    if (hostiles.length === 0) {
      this.selectedTargetId = null;
      return;
    }
    const idx = hostiles.findIndex((h) => h.id === this.selectedTargetId);
    this.selectedTargetId = hostiles[(idx + 1) % hostiles.length].id;
  }

  private stepSimulation(dt: number): void {
    this.simTime += dt;

    if (this.mode === 'title') {
      this.titleOrbitAngle += dt * 0.09;
      // Sleek cruising flight heading north with a gentle banking roll for hero showcase
      this.aircraft.position.x = Math.sin(this.simTime * 0.16) * 28;
      this.aircraft.position.y = this.activeMission.startingAltitude + Math.sin(this.simTime * 0.32) * 8;
      this.aircraft.position.z = 420;
      const bankRad = 0.24 + Math.sin(this.simTime * 0.35) * 0.08;
      const pitchRad = 0.04 + Math.sin(this.simTime * 0.25) * 0.02;
      const qBank = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, bankRad);
      const qPitch = quatFromAxisAngle({ x: 1, y: 0, z: 0 }, pitchRad);
      this.aircraft.quaternion = quatNormalize(quatMultiply(qPitch, qBank));
      this.aircraft.afterburner = true;
      this.enemies.forEach((e) => {
        e.orbitAngle += dt * 0.16 * e.orbitDir;
        e.position.x = Math.cos(e.orbitAngle) * 320;
        e.position.z = -180 + Math.sin(e.orbitAngle) * 260;
        e.position.y = 615 + Math.sin(this.simTime * 0.4 + e.orbitAngle) * 34;
      });
      return;
    }

    if (this.mode !== 'playing') return;

    if (this.defeatDelayTimer >= 0) {
      this.defeatDelayTimer -= dt;
      if (this.defeatDelayTimer <= 0) {
        this.finishMission(false, 'Aircraft hull integrity lost over the Veyra Expanse.');
      }
      return;
    }

    this.elapsedMissionSec += dt;
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.killBannerTimer > 0) {
      this.killBannerTimer -= dt;
      if (this.killBannerTimer <= 0) this.killBanner = null;
    }
    if (this.radioTimer > 0) {
      this.radioTimer -= dt;
      if (this.radioTimer <= 0) this.radioMessage = null;
    }

    const eff = computeEffectiveStats(this.profile);
    const input = this.input.sample(this.profile.settings, dt);
    if (input.cycleTarget) this.cycleTarget();

    // Update flight physics with pilot upgrade modifiers
    const flightParams = {
      ...DEFAULT_FLIGHT_PARAMS,
      maxSpeed: DEFAULT_FLIGHT_PARAMS.maxSpeed * eff.maxSpeedMult,
      maxThrust: DEFAULT_FLIGHT_PARAMS.maxThrust * (0.9 + 0.1 * eff.maxSpeedMult),
      pitchRate: DEFAULT_FLIGHT_PARAMS.pitchRate * eff.turnRateMult,
      rollRate: DEFAULT_FLIGHT_PARAMS.rollRate * eff.turnRateMult,
    };
    this.aircraft = stepFlightPhysics(
      this.aircraft,
      input,
      {
        coordinatedTurn: this.profile.settings.coordinatedTurn,
        autoLevel: this.profile.settings.autoLevel,
        aimAssist: this.profile.settings.aimAssist,
        rudderTrim: this.profile.settings.rudderTrim,
        stallProtect: this.profile.settings.stallProtect,
      },
      flightParams,
      dt
    );

    // Shield regeneration & shield burst
    this.vitals.shieldRegenDelay = Math.max(0, this.vitals.shieldRegenDelay - dt);
    this.vitals.damageFlashTimer = Math.max(0, this.vitals.damageFlashTimer - dt);
    if (this.weapons.shieldBurstActiveTimer > 0) {
      this.vitals.shield = Math.min(this.vitals.maxShield, this.vitals.shield + WEAPON_SPECS.shieldBurst.regenPerSec * dt);
    } else if (this.vitals.shieldRegenDelay <= 0 && this.vitals.shield < this.vitals.maxShield) {
      this.vitals.shield = Math.min(this.vitals.maxShield, this.vitals.shield + 6.5 * dt);
    }

    // Update weapons
    updateWeaponCooldowns(this.weapons, dt, eff.cannonHeatCapMult);
    const fwd = getAircraftForward(this.aircraft.quaternion);
    const right = getAircraftRight(this.aircraft.quaternion);

    // Validate selected target
    let selectedEnemy = this.enemies.find((e) => e.id === this.selectedTargetId && !e.isFriendly && e.koTimer <= 0) || null;
    if (!selectedEnemy) {
      this.cycleTarget();
      selectedEnemy = this.enemies.find((e) => e.id === this.selectedTargetId && !e.isFriendly && e.koTimer <= 0) || null;
    }

    updateMissileLock(
      this.weapons,
      this.aircraft.position,
      fwd,
      selectedEnemy?.id ?? null,
      selectedEnemy?.position ?? null,
      Boolean(selectedEnemy?.cloakActive),
      dt,
      eff.lockSpeedMult
    );

    // Fire nose cannon
    if (input.fireCannon && !this.weapons.cannonOverheated && this.weapons.cannonCooldown <= 0) {
      this.weapons.cannonCooldown = WEAPON_SPECS.cannon.fireRateSec;
      this.weapons.cannonHeat = Math.min(1, this.weapons.cannonHeat + WEAPON_SPECS.cannon.heatPerShot / eff.cannonHeatCapMult);
      if (this.weapons.cannonHeat >= 1) this.weapons.cannonOverheated = true;

      const side = (this.shotsFired % 2 === 0 ? -1 : 1) * 1.45;
      const muzzlePos: Vec3 = {
        x: this.aircraft.position.x + fwd.x * 8 + right.x * side,
        y: this.aircraft.position.y + fwd.y * 8 - 0.8,
        z: this.aircraft.position.z + fwd.z * 8 + right.z * side,
      };
      let shotDir = { ...fwd };
      // Subtle optional aim magnetism inside narrow nose cone
      if (this.profile.settings.aimAssist && selectedEnemy && !selectedEnemy.cloakActive) {
        const lead = computeLeadPoint(muzzlePos, selectedEnemy.position, selectedEnemy.velocity, WEAPON_SPECS.cannon.muzzleSpeed, 1.8);
        const toLead = vecNormalize({ x: lead.x - muzzlePos.x, y: lead.y - muzzlePos.y, z: lead.z - muzzlePos.z });
        if (vecDot(fwd, toLead) > 0.986) {
          shotDir = toLead;
        }
      }
      const sp = WEAPON_SPECS.cannon.muzzleSpeed + this.aircraft.airspeed * 0.45;
      this.spawnProjectile(
        'player',
        true,
        'cannon',
        muzzlePos,
        { x: shotDir.x * sp, y: shotDir.y * sp, z: shotDir.z * sp },
        WEAPON_SPECS.cannon.damage,
        WEAPON_SPECS.cannon.shieldMultiplier,
        WEAPON_SPECS.cannon.maxLife,
        WEAPON_SPECS.cannon.radius
      );
      this.shotsFired++;
      this.audio.playCannon();
    }

    // Fire charged Ion Pulse
    if (input.fireIon && this.weapons.ionCharge >= 0.99 && this.weapons.ionCooldown <= 0) {
      this.weapons.ionCharge = 0;
      this.weapons.ionCooldown = WEAPON_SPECS.ion.cooldownSec;
      const muzzlePos: Vec3 = {
        x: this.aircraft.position.x + fwd.x * 9,
        y: this.aircraft.position.y + fwd.y * 9 - 0.6,
        z: this.aircraft.position.z + fwd.z * 9,
      };
      const sp = WEAPON_SPECS.ion.speed + this.aircraft.airspeed * 0.4;
      this.spawnProjectile(
        'player',
        true,
        'ion',
        muzzlePos,
        { x: fwd.x * sp, y: fwd.y * sp, z: fwd.z * sp },
        Math.round(WEAPON_SPECS.ion.damage * eff.ionDamageMult),
        WEAPON_SPECS.ion.shieldMultiplier,
        WEAPON_SPECS.ion.maxLife,
        WEAPON_SPECS.ion.radius
      );
      this.shotsFired++;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.22);
      this.audio.playIon();
      this.triggerHaptic(35);
    }

    // Launch guided missile (locks onto selected target or fires unguided bore-sight if partial/none)
    if (input.fireMissile && this.weapons.missileCount > 0 && this.weapons.missileCooldown <= 0) {
      this.weapons.missileCount--;
      this.weapons.missileCooldown = WEAPON_SPECS.missile.cooldownSec;
      const side = (this.weapons.missileCount % 2 === 0 ? -1 : 1) * 3.8;
      const launchPos: Vec3 = {
        x: this.aircraft.position.x + right.x * side + fwd.x * 4,
        y: this.aircraft.position.y - 1.2 + right.y * side,
        z: this.aircraft.position.z + right.z * side + fwd.z * 4,
      };
      const lockedId = this.weapons.lockStatus === 'locked' ? this.weapons.lockTargetId : null;
      this.spawnMissile('player', true, launchPos, this.aircraft.quaternion, Math.max(170, this.aircraft.airspeed + 45), lockedId);
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.18);
      this.audio.playMissileLaunch();
      this.triggerHaptic(45);
    }

    // Deploy flares / decoy countermeasures
    if (input.deployFlare && this.weapons.flareCount > 0 && this.weapons.flareCooldown <= 0) {
      this.weapons.flareCount--;
      this.weapons.flareCooldown = WEAPON_SPECS.flare.cooldownSec;
      for (let i = 0; i < 2; i++) {
        const offset = (i === 0 ? -1 : 1) * 4;
        this.spawnFlare(
          true,
          {
            x: this.aircraft.position.x + right.x * offset,
            y: this.aircraft.position.y - 1.5,
            z: this.aircraft.position.z + right.z * offset,
          },
          this.aircraft.velocity
        );
      }
      this.audio.playFlare();
      this.triggerHaptic(25);
    }

    // Shield Burst ability
    if (input.shieldBurst && this.weapons.shieldBurstCooldown <= 0) {
      this.weapons.shieldBurstCooldown = WEAPON_SPECS.shieldBurst.cooldownSec;
      this.weapons.shieldBurstActiveTimer = WEAPON_SPECS.shieldBurst.durationSec;
      this.vitals.shield = Math.min(this.vitals.maxShield, this.vitals.shield + WEAPON_SPECS.shieldBurst.instantRestore);
      this.radioMessage = 'Shield overcharge active.';
      this.radioTimer = 2.4;
      this.audio.playIon();
    }

    // Engine afterburner trail particles
    if (this.aircraft.afterburner && Math.random() < 0.45) {
      this.spawnBurst(
        {
          x: this.aircraft.position.x - fwd.x * 7,
          y: this.aircraft.position.y - fwd.y * 7,
          z: this.aircraft.position.z - fwd.z * 7,
        },
        1,
        0x38bdf8,
        14,
        1.1
      );
    }

    // Update hazards (lightning strikes & ion storms)
    this.inStormHazard = false;
    for (const hz of this.hazards) {
      hz.pulseTimer -= dt;
      hz.activeFlash = Math.max(0, hz.activeFlash - dt);
      if (hz.kind === 'lightning_cell' && hz.pulseTimer <= 0) {
        hz.pulseTimer = 4.5 + this.rng() * 5.0;
        hz.activeFlash = 0.35;
        this.spawnLightningBolt(hz.position);
      }
      const distHz = Math.hypot(this.aircraft.position.x - hz.position.x, this.aircraft.position.z - hz.position.z);
      if (distHz < hz.radius && Math.abs(this.aircraft.position.y - hz.position.y) < hz.height * 0.6) {
        this.inStormHazard = true;
        if (hz.kind === 'ion_cloud') {
          this.damagePlayer(hz.damagePerSec * dt, hz.position, false);
        } else if (hz.activeFlash > 0.22) {
          this.damagePlayer(hz.damagePerSec * 1.4, hz.position, true);
        }
      }
    }

    // Update structures & ring/extraction checks
    this.updateStructures(dt);

    // Update AI & enemy attack token pool
    const maxTokens = this.profile.settings.difficulty === 'apex' ? 4 : this.profile.settings.difficulty === 'ace' ? 3 : 2;
    assignAttackTokens(this.enemies, maxTokens);

    const alivePlatform = this.structures.find((s) => s.kind === 'platform' && !s.destroyed);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      let targetPos = this.aircraft.position;
      let targetVel = this.aircraft.velocity;
      if (e.isFriendly) {
        const hostile = this.enemies.find((o) => !o.isFriendly && o.koTimer <= 0);
        if (hostile) {
          targetPos = hostile.position;
          targetVel = hostile.velocity;
        }
      } else if (alivePlatform && e.id.charCodeAt(e.id.length - 1) % 3 === 0) {
        targetPos = alivePlatform.position;
        targetVel = { x: 0, y: 0, z: 0 };
      }

      const decision = stepEnemyAI(e, targetPos, targetVel, this.enemies, dt, this.simTime);
      if (decision.bossPhaseChanged) {
        this.radioMessage = `Archon-IX entering Phase ${e.bossPhase}! Watch storm discharges.`;
        this.radioTimer = 4.2;
        this.spawnBurst(e.position, 24, 0xf43f5e, 180, 4.2);
        this.spawnLightningBolt(e.position);
        this.hitstopTimer = 0.06;
        this.shakeTrauma = 0.65;
        this.audio.playExplosion(true);
      }

      if (decision.fireProjectile) {
        const spec = ENEMY_SPECS[e.archetype];
        const aimPos = {
          x: targetPos.x + targetVel.x * 0.25,
          y: targetPos.y + targetVel.y * 0.25,
          z: targetPos.z + targetVel.z * 0.25,
        };
        const dir = vecNormalize({
          x: aimPos.x - e.position.x,
          y: aimPos.y - e.position.y,
          z: aimPos.z - e.position.z,
        });
        const sp = spec.projectileSpeed;
        const shots = e.archetype === 'boss_archon' ? (e.bossPhase === 3 ? 3 : 2) : 1;
        for (let s = 0; s < shots; s++) {
          const spread = (s - (shots - 1) * 0.5) * 0.08;
          this.spawnProjectile(
            e.id,
            Boolean(e.isFriendly),
            e.isFriendly ? 'cannon' : spec.projectileKind,
            { x: e.position.x + dir.x * (e.radius + 4), y: e.position.y, z: e.position.z + dir.z * (e.radius + 4) },
            { x: (dir.x + spread) * sp, y: dir.y * sp, z: (dir.z - spread * 0.5) * sp },
            spec.projectileDamage,
            1.0,
            2.9,
            spec.projectileKind === 'boss_orb' ? 7 : 4.2
          );
        }
      }

      if (decision.fireMissile && !e.isFriendly) {
        this.spawnMissile(e.id, false, e.position, e.quaternion, e.speed + 60, 'player');
      }

      // Remove destroyed craft after KO tumble finishes
      if (e.hp <= 0 && e.koTimer <= 0) {
        const rig = this.enemyRigs.get(e.id);
        if (rig) {
          this.enemyGroup.remove(rig.root);
          this.enemyRigs.delete(e.id);
        }
        this.enemies.splice(i, 1);
      }
    }

    // Update projectiles & swept collisions
    this.updateProjectiles(dt);

    // Update guided missiles
    this.updateMissiles(dt);

    // Update flares
    for (const fl of this.flares) {
      if (!fl.active) continue;
      fl.life += dt;
      fl.position.x += fl.velocity.x * dt;
      fl.position.y += fl.velocity.y * dt;
      fl.position.z += fl.velocity.z * dt;
      fl.velocity.y -= 18 * dt;
      if (fl.life >= fl.maxLife) {
        fl.active = false;
        const m = this.flareMeshes.get(fl.id);
        if (m) {
          this.flareGroup.remove(m);
          this.flareMeshes.delete(fl.id);
        }
      }
    }

    this.evaluateWaves();
    this.evaluateObjectives();

    // Update continuous Web Audio synthesizer
    const incomingMissile = this.missiles.some((m) => m.active && !m.friendly && m.targetId === 'player');
    this.audio.updateContinuous(
      true,
      clamp(this.aircraft.airspeed / DEFAULT_FLIGHT_PARAMS.maxSpeed, 0, 1),
      this.aircraft.afterburner,
      this.weapons.lockStatus,
      incomingMissile,
      dt
    );
  }

  private updateStructures(dt: number): void {
    const allPrimaryDone = this.objectives
      .filter((o) => !o.optional && o.kind !== 'extract')
      .every((o) => o.completed);

    for (const st of this.structures) {
      if (st.kind === 'relay_ring' && !this.passedRings.has(st.id)) {
        const d = Math.hypot(
          this.aircraft.position.x - st.position.x,
          this.aircraft.position.y - st.position.y,
          this.aircraft.position.z - st.position.z
        );
        if (d < st.radius + 14) {
          this.passedRings.add(st.id);
          this.score += 150;
          this.radioMessage = `${st.name} cleared.`;
          this.radioTimer = 2.6;
          this.spawnBurst(st.position, 14, 0x22d3ee, 95, 2.2);
          this.audio.playHit(true);
          const mesh = this.structureMeshes.get(st.id);
          if (mesh) mesh.visible = false;
        }
      }

      if (st.kind === 'extraction_gate') {
        st.active = allPrimaryDone;
        const mesh = this.structureMeshes.get(st.id);
        if (mesh) {
          mesh.visible = true;
          mesh.rotation.z += dt * (allPrimaryDone ? 1.4 : 0.2);
        }
        if (allPrimaryDone) {
          const d = Math.hypot(
            this.aircraft.position.x - st.position.x,
            this.aircraft.position.y - st.position.y,
            this.aircraft.position.z - st.position.z
          );
          if (d < st.radius + 26) {
            this.score += 500;
            this.finishMission(true, 'Extraction gate reached. Veyra corridor secured.');
          }
        }
      }

      if (st.kind === 'harvester' && !st.destroyed) {
        const mesh = this.structureMeshes.get(st.id);
        if (mesh) mesh.rotation.y += dt * 0.45;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.prevPosition.x = p.position.x;
      p.prevPosition.y = p.position.y;
      p.prevPosition.z = p.position.z;
      p.position.x += p.velocity.x * dt;
      p.position.y += p.velocity.y * dt;
      p.position.z += p.velocity.z * dt;

      if (p.friendly) {
        // Test against enemy craft & components
        let hit = false;
        for (const e of this.enemies) {
          if (e.isFriendly || e.koTimer > 0) continue;
          const hitRad = e.radius + p.radius;
          if (segmentPointDistanceSq(p.prevPosition, p.position, e.position) <= hitRad * hitRad) {
            this.damageEnemy(e, p.prevPosition, p.damage, p.shieldMultiplier, p.ownerId === 'player');
            hit = true;
            break;
          }
        }
        // Test against hostile structures (harvester)
        if (!hit) {
          for (const st of this.structures) {
            if (st.friendly || st.destroyed) continue;
            const r = st.radius + p.radius;
            if (segmentPointDistanceSq(p.prevPosition, p.position, st.position) <= r * r) {
              st.hp = Math.max(0, st.hp - p.damage);
              this.spawnBurst(p.position, 6, 0xd946ef, 80, 1.8);
              if (p.ownerId === 'player') {
                this.shotsHit++;
                this.hitMarkerTimer = 0.14;
                this.audio.playHit(true);
              }
              if (st.hp <= 0) {
                st.destroyed = true;
                this.score += 1200;
                this.spawnBurst(st.position, 36, 0xd946ef, 220, 4.8);
                this.audio.playExplosion(true);
                this.hitstopTimer = 0.06;
                const sm = this.structureMeshes.get(st.id);
                if (sm) sm.visible = false;
                this.radioMessage = `${st.name} destroyed!`;
                this.radioTimer = 4.2;
              }
              hit = true;
              break;
            }
          }
        }
        if (hit) p.active = false;
      } else {
        // Enemy shot vs player
        if (segmentPointDistanceSq(p.prevPosition, p.position, this.aircraft.position) <= (11 + p.radius) ** 2) {
          this.damagePlayer(p.damage, p.prevPosition, true);
          p.active = false;
          continue;
        }
        // Enemy shot vs friendly defendable platform
        for (const st of this.structures) {
          if (!st.friendly || st.kind !== 'platform' || st.destroyed) continue;
          if (segmentPointDistanceSq(p.prevPosition, p.position, st.position) <= (st.radius + p.radius) ** 2) {
            st.hp = Math.max(0, st.hp - p.damage * 1.15);
            this.spawnBurst(p.position, 5, 0xf5a524, 65, 1.5);
            if (st.hp <= 0) {
              st.destroyed = true;
              this.spawnBurst(st.position, 40, 0xf5a524, 240, 5.2);
              this.finishMission(false, `${st.name} was destroyed.`);
            }
            p.active = false;
            break;
          }
        }
      }
    }
  }

  private updateMissiles(dt: number): void {
    for (const m of this.missiles) {
      if (!m.active) continue;
      let targetPos: Vec3 | null = null;
      let targetVel: Vec3 | null = null;
      if (m.targetId === 'player') {
        targetPos = this.aircraft.position;
        targetVel = this.aircraft.velocity;
      } else if (m.targetId) {
        const tgt = this.enemies.find((e) => e.id === m.targetId && e.koTimer <= 0);
        if (tgt && !tgt.cloakActive) {
          targetPos = tgt.position;
          targetVel = tgt.velocity;
        }
      }

      stepMissileGuidance(m, targetPos, targetVel, this.flares, dt);
      m.trailTimer += dt;
      if (m.trailTimer > 0.04) {
        m.trailTimer = 0;
        this.spawnBurst(m.position, 1, m.friendly ? 0xe0f2fe : 0xfda4af, 12, 1.35);
      }

      let detonate = m.life >= m.maxLife;
      if (!detonate && m.friendly) {
        for (const e of this.enemies) {
          if (e.isFriendly || e.koTimer > 0) continue;
          const d = Math.hypot(m.position.x - e.position.x, m.position.y - e.position.y, m.position.z - e.position.z);
          if (d <= e.radius + m.proximityRadius) {
            this.damageEnemy(e, m.position, m.damage, 1.25, m.ownerId === 'player');
            this.spawnBurst(m.position, 18, 0xf5a524, 150, 2.8);
            detonate = true;
            break;
          }
        }
        if (!detonate) {
          for (const st of this.structures) {
            if (st.friendly || st.destroyed) continue;
            const d = Math.hypot(m.position.x - st.position.x, m.position.y - st.position.y, m.position.z - st.position.z);
            if (d <= st.radius + m.proximityRadius) {
              st.hp = Math.max(0, st.hp - m.damage * 1.15);
              this.spawnBurst(m.position, 20, 0xd946ef, 160, 3.0);
              if (st.hp <= 0) {
                st.destroyed = true;
                this.score += 1200;
                const sm = this.structureMeshes.get(st.id);
                if (sm) sm.visible = false;
              }
              detonate = true;
              break;
            }
          }
        }
      } else if (!detonate && !m.friendly) {
        const d = Math.hypot(
          m.position.x - this.aircraft.position.x,
          m.position.y - this.aircraft.position.y,
          m.position.z - this.aircraft.position.z
        );
        if (d <= 18) {
          this.damagePlayer(m.damage, m.position, true);
          this.spawnBurst(m.position, 16, 0xf43f5e, 120, 2.4);
          detonate = true;
        }
      }

      if (detonate) {
        m.active = false;
        const mesh = this.missileMeshes.get(m.id);
        if (mesh) {
          this.missileGroup.remove(mesh);
          this.missileMeshes.delete(m.id);
        }
      }
    }
  }

  private damageEnemy(
    e: EnemyEntity,
    fromPos: Vec3,
    rawDamage: number,
    shieldMult: number,
    fromPlayer: boolean
  ): void {
    // Check if shot destroys a boss/guardian component first
    for (const comp of e.components) {
      if (comp.destroyed) continue;
      const worldComp = {
        x: e.position.x + comp.offset.x,
        y: e.position.y + comp.offset.y,
        z: e.position.z + comp.offset.z,
      };
      if (Math.hypot(fromPos.x - worldComp.x, fromPos.y - worldComp.y, fromPos.z - worldComp.z) < 28) {
        comp.hp = Math.max(0, comp.hp - rawDamage * 0.85);
        if (comp.hp <= 0) {
          comp.destroyed = true;
          this.score += 450;
          this.radioMessage = `${comp.label} disabled!`;
          this.radioTimer = 3.2;
          this.spawnBurst(worldComp, 24, 0xf43f5e, 165, 3.4);
          this.audio.playExplosion(true);
          const rig = this.enemyRigs.get(e.id);
          const cm = rig?.componentMeshes.get(comp.id);
          if (cm) cm.visible = false;
        }
        break;
      }
    }

    const res = applyDirectionalDamage(
      {
        hp: e.hp,
        shield: e.shield,
        shieldFrontBonus: e.shieldFrontBonus,
        position: e.position,
        forward: getAircraftForward(e.quaternion),
      },
      fromPos,
      rawDamage,
      shieldMult
    );
    e.hp = Math.max(0, e.hp - res.hpDamage);
    e.shield = Math.max(0, e.shield - res.shieldDamage);
    e.hitFlash = 0.08;

    this.spawnBurst(e.position, res.shieldDamage > 0 ? 5 : 6, res.shieldDamage > 0 ? 0xe879f9 : 0xf5a524, 75, 1.5);
    if (fromPlayer) {
      this.shotsHit++;
      this.hitMarkerTimer = 0.14;
      this.audio.playHit(res.shieldDamage > 0);
    }

    if (e.hp <= 0 && e.koTimer <= 0) {
      e.koTimer = e.archetype === 'boss_archon' ? 1.1 : 0.42;
      this.kills++;
      this.score += e.scoreValue;
      this.killBanner = `${e.callsign} DOWN +${e.scoreValue}`;
      this.killBannerTimer = 2.6;
      this.hitstopTimer = e.archetype === 'boss_archon' ? 0.08 : 0.04;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + (e.archetype === 'boss_archon' ? 0.85 : 0.3));
      this.spawnBurst(e.position, e.archetype === 'boss_archon' ? 42 : 22, 0xf5a524, 210, e.archetype === 'boss_archon' ? 5.2 : 2.9);
      this.audio.playExplosion(e.archetype === 'boss_archon' || e.archetype === 'guardian');
      this.triggerHaptic(e.archetype === 'boss_archon' ? [60, 40, 120] : 50);
    }
  }

  private damagePlayer(amount: number, fromPos: Vec3, triggerFeedback: boolean): void {
    if (!this.vitals.alive || this.defeatDelayTimer >= 0) return;
    const shieldScale = this.weapons.shieldBurstActiveTimer > 0 ? 0.45 : 1.0;
    let remaining = amount * shieldScale;
    if (this.vitals.shield > 0) {
      const absorbed = Math.min(this.vitals.shield, remaining);
      this.vitals.shield -= absorbed;
      remaining -= absorbed;
    }
    if (remaining > 0) {
      this.vitals.hull = Math.max(0, this.vitals.hull - remaining);
      this.damageTaken += remaining;
    }
    this.vitals.shieldRegenDelay = 3.2;
    if (triggerFeedback) {
      this.vitals.damageFlashTimer = 0.28;
      this.vitals.damageDirection = {
        x: fromPos.x - this.aircraft.position.x,
        y: fromPos.y - this.aircraft.position.y,
        z: fromPos.z - this.aircraft.position.z,
      };
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.24);
      this.triggerHaptic(40);
    }
    if (this.vitals.hull <= 0) {
      this.vitals.alive = false;
      this.defeatDelayTimer = 0.65;
      this.audio.playExplosion(true);
    }
  }

  private evaluateObjectives(): void {
    let allPrimaryComplete = true;
    for (const obj of this.objectives) {
      if (obj.kind === 'pass_gates') {
        obj.progress = this.passedRings.size;
        obj.completed = obj.progress >= obj.targetValue;
      } else if (obj.kind === 'destroy_count') {
        obj.progress = this.kills;
        obj.completed = obj.progress >= obj.targetValue;
      } else if (obj.kind === 'defend_structure') {
        const plat = this.structures.find((s) => s.kind === 'platform');
        obj.progress = plat && !plat.destroyed ? 1 : 0;
        obj.completed = Boolean(plat && !plat.destroyed && this.kills >= (this.objectives.find((x) => x.kind === 'destroy_count')?.targetValue ?? 9));
        obj.failed = Boolean(plat?.destroyed);
      } else if (obj.kind === 'destroy_structure') {
        const harv = this.structures.find((s) => s.kind === 'harvester');
        obj.progress = harv?.destroyed ? 1 : 0;
        obj.completed = Boolean(harv?.destroyed);
      } else if (obj.kind === 'defeat_boss') {
        const bossAlive = this.enemies.some((e) => e.archetype === 'boss_archon' && e.hp > 0);
        const bossSpawned = this.firedWaves.size > 0;
        obj.progress = bossSpawned && !bossAlive ? 1 : 0;
        obj.completed = obj.progress >= 1;
      } else if (obj.kind === 'extract') {
        obj.progress = 0;
      }

      if (!obj.optional && !obj.completed) allPrimaryComplete = false;
    }

    // Missions without an extraction gate finish automatically once all primary objectives complete
    if (allPrimaryComplete && !this.objectives.some((o) => o.kind === 'extract')) {
      this.finishMission(true, 'All primary objectives complete. Sector secured.');
    }
  }

  private finishMission(victory: boolean, reason: string): void {
    if (this.mode === 'gameover') return;
    this.mode = 'gameover';
    this.input.clearAll();
    this.audio.updateContinuous(false, 0, false, 'none', false, 0);
    if (victory) this.audio.playVictory();
    else this.audio.playDefeat();

    const medal = computeMedal(victory, this.score, this.activeMission.medalThresholds);
    const creditsEarned = victory ? Math.round(this.score * 0.25 + (medal === 'gold' ? 280 : medal === 'silver' ? 160 : 80)) : Math.round(this.score * 0.08);
    const optionalCompleted = this.objectives.filter((o) => o.optional && o.completed).length;

    const summary: DebriefSummary = {
      missionId: this.activeMission.id,
      missionCode: this.activeMission.code,
      missionTitle: this.activeMission.title,
      victory,
      score: Math.round(this.score),
      bestScore: Math.round(Math.max(this.score, this.profile.missionRecords[this.activeMission.id].bestScore)),
      medal,
      clearTimeSec: Math.round(this.elapsedMissionSec),
      kills: this.kills,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      accuracyPct: this.shotsFired > 0 ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100)) : 0,
      damageTaken: Math.round(this.damageTaken),
      objectivesCompleted: this.objectives.filter((o) => o.completed).length,
      objectivesTotal: this.objectives.length,
      optionalCompleted,
      newUnlock: victory && this.activeMission.unlockReward ? this.activeMission.unlockReward : null,
      reason,
    };

    this.callbacks.onGameOver(summary, creditsEarned);
  }

  private updateVisuals(dt: number): void {
    // Player jet visual sync
    this.playerRig.root.position.set(this.aircraft.position.x, this.aircraft.position.y, this.aircraft.position.z);
    this.playerRig.root.quaternion.set(
      this.aircraft.quaternion.x,
      this.aircraft.quaternion.y,
      this.aircraft.quaternion.z,
      this.aircraft.quaternion.w
    );

    // Control surfaces & afterburner flames
    this.playerRig.leftAileron.rotation.x = this.aircraft.controlSurfaceRoll * 0.35 + this.aircraft.controlSurfacePitch * 0.28;
    this.playerRig.rightAileron.rotation.x = -this.aircraft.controlSurfaceRoll * 0.35 + this.aircraft.controlSurfacePitch * 0.28;
    this.playerRig.leftRudder.rotation.y = this.aircraft.controlSurfaceYaw * 0.3;
    this.playerRig.rightRudder.rotation.y = this.aircraft.controlSurfaceYaw * 0.3;
    const abScale = this.aircraft.afterburner ? 1.85 + Math.sin(this.simTime * 42) * 0.18 : 0.45 + this.aircraft.throttle * 0.65;
    this.playerRig.afterburners.forEach((f) => {
      f.scale.set(1, 1, abScale);
      (f.material as THREE.MeshBasicMaterial).color.setHex(this.aircraft.afterburner ? 0xf59e0b : 0x22d3ee);
    });

    // Enemies visual sync
    for (const e of this.enemies) {
      const rig = this.enemyRigs.get(e.id);
      if (!rig) continue;
      rig.root.position.set(e.position.x, e.position.y, e.position.z);
      rig.root.quaternion.set(e.quaternion.x, e.quaternion.y, e.quaternion.z, e.quaternion.w);
      if (rig.spinner) rig.spinner.rotation.y += dt * (e.archetype === 'boss_archon' ? 1.1 : 2.2);
      if (rig.shieldShell) {
        rig.shieldShell.visible = e.shield > 0;
        if (e.shield > 0) {
          (rig.shieldShell.material as THREE.MeshBasicMaterial).opacity =
            0.09 + 0.14 * (e.shield / Math.max(1, e.maxShield)) + (e.hitFlash > 0 ? 0.25 : 0);
        }
      }
      if (rig.telegraphLight) {
        (rig.telegraphLight.material as THREE.MeshBasicMaterial).opacity = e.telegraphActive ? 0.85 : 0;
        const sc = e.telegraphActive ? 1 + Math.sin(this.simTime * 30) * 0.25 : 0.5;
        rig.telegraphLight.scale.setScalar(sc);
      }
      rig.hitMaterials.forEach((m) => {
        if (e.hitFlash > 0) {
          m.emissive.setHex(0xffffff);
          m.emissiveIntensity = 0.9;
        } else {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      });
      if (e.archetype === 'phantom') {
        const targetOpacity = e.cloakActive ? 0.14 : 1.0;
        rig.cloakMaterials.forEach((m) => {
          m.opacity += (targetOpacity - m.opacity) * Math.min(1, dt * 6);
        });
      }
    }

    // Projectiles instanced matrix updates
    let pCount = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;
      this._vec3.set(p.position.x, p.position.y, p.position.z);
      this._vec3b.set(p.velocity.x, p.velocity.y, p.velocity.z).normalize();
      this._mat4.lookAt(this._vec3, this._vec3c.copy(this._vec3).add(this._vec3b), THREE.Object3D.DEFAULT_UP);
      const sx = p.kind === 'ion' ? 2.4 : p.kind === 'boss_orb' ? 2.8 : 0.85;
      const sz = p.kind === 'ion' ? 2.6 : p.kind === 'enemy_lance' ? 2.8 : 1.25;
      this._scale.set(sx, sx, sz);
      this._mat4.scale(this._scale);
      this._mat4.setPosition(this._vec3);
      this.projInstanced.setMatrixAt(pCount, this._mat4);
      this._color.setHex(
        p.kind === 'ion' ? 0x22d3ee : p.kind === 'cannon' ? 0xfde047 : p.kind === 'enemy_lance' ? 0xf43f5e : 0xe879f9
      );
      this.projInstanced.setColorAt(pCount, this._color);
      pCount++;
    }
    this.projInstanced.count = pCount;
    this.projInstanced.instanceMatrix.needsUpdate = true;
    if (this.projInstanced.instanceColor) this.projInstanced.instanceColor.needsUpdate = true;

    // Missile & flare meshes
    for (const m of this.missiles) {
      if (!m.active) continue;
      const mesh = this.missileMeshes.get(m.id);
      if (mesh) {
        mesh.position.set(m.position.x, m.position.y, m.position.z);
        mesh.quaternion.set(m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w);
      }
    }
    for (const f of this.flares) {
      if (!f.active) continue;
      const mesh = this.flareMeshes.get(f.id);
      if (mesh) {
        mesh.position.set(f.position.x, f.position.y, f.position.z);
        mesh.scale.setScalar(1 + Math.sin(this.simTime * 28 + f.id) * 0.25);
      }
    }

    // Particles instanced update
    let ptCount = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        pt.active = false;
        continue;
      }
      pt.pos.addScaledVector(pt.vel, dt);
      const t = 1 - pt.life / pt.maxLife;
      this._quat.identity();
      this._scale.setScalar(pt.scale * t);
      this._mat4.compose(pt.pos, this._quat, this._scale);
      this.particleInstanced.setMatrixAt(ptCount, this._mat4);
      this.particleInstanced.setColorAt(ptCount, pt.color);
      ptCount++;
    }
    this.particleInstanced.count = ptCount;
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;

    // Lightning bolts fade
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      const b = this.lightningBolts[i];
      b.timer -= dt;
      (b.line.material as THREE.LineBasicMaterial).opacity = clamp(b.timer / 0.28, 0, 1);
      if (b.timer <= 0) {
        this.lightningGroup.remove(b.line);
        b.line.geometry.dispose();
        this.lightningBolts.splice(i, 1);
      }
    }

    // Camera choreography
    this.updateCamera(dt);
  }

  private updateCamera(dt: number): void {
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.45);
    const shakeAmt = this.profile.settings.reducedMotion ? 0 : this.shakeTrauma * this.shakeTrauma;

    const jetPos = this._vec3.set(this.aircraft.position.x, this.aircraft.position.y, this.aircraft.position.z);
    const jetQuat = this._quat.set(
      this.aircraft.quaternion.x,
      this.aircraft.quaternion.y,
      this.aircraft.quaternion.z,
      this.aircraft.quaternion.w
    );

    if (this.mode === 'title') {
      this.cockpitRig.root.visible = false;
      this.playerRig.root.visible = true;
      // Frame the VX-9 Wraith in a dramatic 3/4 rear-right hero angle looking across
      // the wings toward the amber dawn horizon, clouds, and orbital lift spire.
      const swayX = Math.sin(this.titleOrbitAngle) * 2.4;
      const swayY = Math.cos(this.titleOrbitAngle * 0.8) * 1.1;
      const isPortrait = this.height > this.width;
      const desired = this._vec3b.set(
        jetPos.x + (isPortrait ? 13.5 : 15.5) + swayX,
        jetPos.y + (isPortrait ? 5.2 : 4.2) + swayY,
        jetPos.z + (isPortrait ? 17.5 : 14.5)
      );
      if (!this.titleCameraSnapped) {
        this.camera.position.copy(desired);
        this.titleCameraSnapped = true;
      } else {
        this.camera.position.lerp(desired, 1 - Math.exp(-3.5 * dt));
      }
      // Shift lookAt slightly left on landscape so jet sits cleanly in the right two-thirds
      const lookLeft = isPortrait ? 0 : -4.8;
      this.camera.lookAt(jetPos.x + lookLeft, jetPos.y + 0.6, jetPos.z - 8);
      this.camera.fov = isPortrait ? 54 : 48;
      this.camera.updateProjectionMatrix();
      return;
    }

    const camMode = this.profile.settings.cameraMode;
    const isCockpit = camMode === 'cockpit';
    this.cockpitRig.root.visible = isCockpit;
    this.playerRig.root.visible = !isCockpit;

    const fwd = getAircraftForward(this.aircraft.quaternion);
    const up = getAircraftUp(this.aircraft.quaternion);
    const right = getAircraftRight(this.aircraft.quaternion);

    if (isCockpit) {
      this.camera.position.set(
        jetPos.x + up.x * 1.2 + fwd.x * 1.8,
        jetPos.y + up.y * 1.2 + fwd.y * 1.8,
        jetPos.z + up.z * 1.2 + fwd.z * 1.8
      );
      this.camera.quaternion.copy(jetQuat);

      // Animate cockpit stick, throttle lever, and warning indicator
      this.cockpitRig.stickPivot.rotation.z = -this.aircraft.controlSurfaceRoll * 0.28;
      this.cockpitRig.stickPivot.rotation.x = this.aircraft.controlSurfacePitch * 0.28;
      this.cockpitRig.throttleLever.position.z = -0.35 - this.aircraft.throttle * 0.22;
      const incoming = this.missiles.some((m) => m.active && !m.friendly && m.targetId === 'player');
      this.cockpitRig.warningMat.emissiveIntensity = incoming || this.aircraft.stalling ? 2.2 : 0.0;
    } else if (camMode === 'chase') {
      const targetPos = this._vec3b.set(
        jetPos.x - fwd.x * 23 + up.x * 6.5,
        jetPos.y - fwd.y * 23 + up.y * 6.5,
        jetPos.z - fwd.z * 23 + up.z * 6.5
      );
      this.camPosCurrent.lerp(targetPos, 1 - Math.exp(-8.5 * dt));
      this.camQuatCurrent.slerp(jetQuat, 1 - Math.exp(-7.5 * dt));
      this.camera.position.copy(this.camPosCurrent);
      this.camera.quaternion.copy(this.camQuatCurrent);
    } else if (camMode === 'wing') {
      const targetPos = this._vec3b.set(
        jetPos.x + right.x * 15 - fwd.x * 9 + up.x * 4,
        jetPos.y + right.y * 15 - fwd.y * 9 + up.y * 4,
        jetPos.z + right.z * 15 - fwd.z * 9 + up.z * 4
      );
      this.camPosCurrent.lerp(targetPos, 1 - Math.exp(-7 * dt));
      this.camera.position.copy(this.camPosCurrent);
      this.camera.lookAt(jetPos.x + fwd.x * 18, jetPos.y + fwd.y * 18, jetPos.z + fwd.z * 18);
    } else if (camMode === 'tactical') {
      const targetPos = this._vec3b.set(jetPos.x, jetPos.y + 185, jetPos.z + 125);
      this.camPosCurrent.lerp(targetPos, 1 - Math.exp(-4.5 * dt));
      this.camera.position.copy(this.camPosCurrent);
      this.camera.lookAt(jetPos);
    } else {
      // Replay orbit
      this.replayAngle += dt * 0.45;
      const targetPos = this._vec3b.set(
        jetPos.x + Math.sin(this.replayAngle) * 32,
        jetPos.y + 9,
        jetPos.z + Math.cos(this.replayAngle) * 32
      );
      this.camPosCurrent.lerp(targetPos, 1 - Math.exp(-4.5 * dt));
      this.camera.position.copy(this.camPosCurrent);
      this.camera.lookAt(jetPos);
    }

    // Apply decaying trauma camera shake
    if (shakeAmt > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * shakeAmt * 2.1;
      this.camera.position.y += (Math.random() - 0.5) * shakeAmt * 2.1;
    }

    // Dynamic FOV sensation on afterburner
    const targetFov = this.aircraft.afterburner ? 82 : 68 + clamp((this.aircraft.airspeed - 120) / 180, 0, 1) * 7;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
    this.camera.updateProjectionMatrix();
  }

  private emitHud(): void {
    const selected = this.enemies.find((e) => e.id === this.selectedTargetId && e.koTimer <= 0) || null;
    const projections: HudProjection[] = [];
    const radarContacts: RadarContact[] = [];
    const radarRange = 2200;

    const projectVec = (pos: Vec3): { x: number; y: number; inFront: boolean } => {
      this._vec3.set(pos.x, pos.y, pos.z).project(this.camera);
      const inFront = this._vec3.z >= -1 && this._vec3.z <= 1;
      return {
        x: (this._vec3.x + 1) * 0.5,
        y: (1 - this._vec3.y) * 0.5,
        inFront,
      };
    };

    for (const e of this.enemies) {
      if (e.koTimer > 0) continue;
      if (e.cloakActive && e.archetype === 'phantom') continue;
      const dist = Math.hypot(
        e.position.x - this.aircraft.position.x,
        e.position.y - this.aircraft.position.y,
        e.position.z - this.aircraft.position.z
      );

      // Radar relative coordinates
      const relWorld: Vec3 = {
        x: e.position.x - this.aircraft.position.x,
        y: e.position.y - this.aircraft.position.y,
        z: e.position.z - this.aircraft.position.z,
      };
      const localRel = inverseRotateVecByQuat(relWorld, this.aircraft.quaternion);
      radarContacts.push({
        id: e.id,
        dx: clamp(localRel.x / radarRange, -0.95, 0.95),
        dz: clamp(localRel.z / radarRange, -0.95, 0.95),
        dy: localRel.y > 40 ? 1 : localRel.y < -40 ? -1 : 0,
        friendly: Boolean(e.isFriendly),
        selected: e.id === this.selectedTargetId,
        missile: false,
        objective: Boolean(e.isObjectiveTarget),
        boss: e.archetype === 'boss_archon',
      });

      const proj = projectVec(e.position);
      const isSelected = e.id === this.selectedTargetId;
      let leadX: number | undefined;
      let leadY: number | undefined;
      let leadVisible = false;
      if (isSelected && !e.isFriendly) {
        const leadPt = computeLeadPoint(
          this.aircraft.position,
          e.position,
          e.velocity,
          WEAPON_SPECS.cannon.muzzleSpeed + this.aircraft.airspeed * 0.45,
          2.2
        );
        const lp = projectVec(leadPt);
        if (lp.inFront && lp.x >= 0.02 && lp.x <= 0.98 && lp.y >= 0.02 && lp.y <= 0.98) {
          leadX = lp.x;
          leadY = lp.y;
          leadVisible = true;
        }
      }

      projections.push({
        id: e.id,
        label: e.callsign,
        x: clamp(proj.x, 0.05, 0.95),
        y: clamp(proj.y, 0.08, 0.92),
        leadX,
        leadY,
        leadVisible,
        inFront: proj.inFront,
        distance: Math.round(dist),
        hpRatio: clamp(e.hp / Math.max(1, e.maxHp), 0, 1),
        shieldRatio: e.maxShield > 0 ? clamp(e.shield / e.maxShield, 0, 1) : 0,
        locked: this.weapons.lockStatus === 'locked' && this.weapons.lockTargetId === e.id,
        locking: this.weapons.lockStatus === 'acquiring' && this.weapons.lockTargetId === e.id,
        isSelected,
        friendly: Boolean(e.isFriendly),
        isObjective: Boolean(e.isObjectiveTarget),
        archetype: e.archetype,
      });
    }

    // Add only the next active relay ring (plus harvester / active extraction gate) so markers never overlap
    let nextRingAdded = false;
    for (const st of this.structures) {
      if (st.destroyed) continue;
      if (st.kind === 'relay_ring') {
        if (this.passedRings.has(st.id) || nextRingAdded) continue;
        nextRingAdded = true;
      }
      if (st.kind === 'extraction_gate' && !st.active) continue;
      if (st.kind === 'lift_tower') continue;
      const dist = Math.hypot(
        st.position.x - this.aircraft.position.x,
        st.position.y - this.aircraft.position.y,
        st.position.z - this.aircraft.position.z
      );
      const proj = projectVec(st.position);
      projections.push({
        id: st.id,
        label: st.kind === 'relay_ring' ? 'RING' : st.kind === 'extraction_gate' ? 'EXTRACT' : st.name,
        x: clamp(proj.x, 0.05, 0.95),
        y: clamp(proj.y, 0.08, 0.92),
        inFront: proj.inFront,
        distance: Math.round(dist),
        hpRatio: clamp(st.hp / Math.max(1, st.maxHp), 0, 1),
        shieldRatio: 0,
        locked: false,
        locking: false,
        isSelected: false,
        friendly: st.friendly,
        isObjective: true,
        archetype: st.kind,
      });
    }

    // Incoming missile radar contacts
    let incomingMissileWarning = false;
    let incomingMissileDistance = 9999;
    for (const m of this.missiles) {
      if (!m.active || m.friendly) continue;
      if (m.targetId === 'player') {
        incomingMissileWarning = true;
        const d = Math.hypot(
          m.position.x - this.aircraft.position.x,
          m.position.y - this.aircraft.position.y,
          m.position.z - this.aircraft.position.z
        );
        incomingMissileDistance = Math.min(incomingMissileDistance, d);
      }
      const localRel = inverseRotateVecByQuat(
        {
          x: m.position.x - this.aircraft.position.x,
          y: m.position.y - this.aircraft.position.y,
          z: m.position.z - this.aircraft.position.z,
        },
        this.aircraft.quaternion
      );
      radarContacts.push({
        id: `m_${m.id}`,
        dx: clamp(localRel.x / radarRange, -0.95, 0.95),
        dz: clamp(localRel.z / radarRange, -0.95, 0.95),
        dy: 0,
        friendly: false,
        selected: false,
        missile: true,
        objective: false,
        boss: false,
      });
    }

    const defended = this.structures.find((s) => (s.kind === 'platform' || s.kind === 'harvester') && !s.destroyed);

    // Progressive tutorial hint on OP-01
    let tutorialHint: string | null = null;
    if (this.activeMission.id === 'redline') {
      if (this.elapsedMissionSec < 12) {
        tutorialHint = 'Steer through the cyan relay rings ahead';
      } else if (this.kills === 0) {
        tutorialHint = 'Lead the reticle on target and fire Cannon [Space]';
      } else if (this.weapons.lockStatus === 'locked') {
        tutorialHint = 'Lock acquired — launch Missile [E]';
      } else if (incomingMissileWarning) {
        tutorialHint = 'Incoming missile — deploy Flares [F]';
      }
    }

    const snapshot: HudSnapshot = {
      speedKts: Math.round(this.aircraft.airspeed * 1.94384),
      mach: Number(((this.aircraft.airspeed * 1.94384) / 661).toFixed(2)),
      altitudeM: Math.round(this.aircraft.altitude),
      headingDeg: Math.round(this.aircraft.headingDeg),
      pitchDeg: Math.round(this.aircraft.pitchDeg),
      rollDeg: Math.round(this.aircraft.rollDeg),
      throttlePct: Math.round(clamp(this.aircraft.throttle, 0, 1.2) * 100),
      afterburner: this.aircraft.afterburner,
      gLoad: Number(this.aircraft.gLoad.toFixed(1)),
      aoaDeg: Math.round(this.aircraft.aoaDeg),
      stalling: this.aircraft.stalling,
      overspeed: this.aircraft.overspeed,
      fuelPct: Math.round(this.aircraft.fuel),
      hullPct: Math.round((this.vitals.hull / Math.max(1, this.vitals.maxHull)) * 100),
      shieldPct: Math.round((this.vitals.shield / Math.max(1, this.vitals.maxShield)) * 100),
      cannonHeatPct: Math.round(this.weapons.cannonHeat * 100),
      cannonOverheated: this.weapons.cannonOverheated,
      missiles: this.weapons.missileCount,
      maxMissiles: this.weapons.maxMissiles,
      missileReloadPct: Math.round((this.weapons.missileReloadTimer / WEAPON_SPECS.missile.reloadSec) * 100),
      ionChargePct: Math.round(this.weapons.ionCharge * 100),
      flares: this.weapons.flareCount,
      maxFlares: this.weapons.maxFlares,
      shieldBurstCooldown: Number(this.weapons.shieldBurstCooldown.toFixed(1)),
      shieldBurstActive: this.weapons.shieldBurstActiveTimer > 0,
      lockStatus: this.weapons.lockStatus,
      lockProgress: this.weapons.lockProgress,
      selectedTarget: selected
        ? {
            id: selected.id,
            callsign: selected.callsign,
            archetype: ENEMY_SPECS[selected.archetype].name,
            distance: Math.round(
              Math.hypot(
                selected.position.x - this.aircraft.position.x,
                selected.position.y - this.aircraft.position.y,
                selected.position.z - this.aircraft.position.z
              )
            ),
            hpPct: Math.round((selected.hp / Math.max(1, selected.maxHp)) * 100),
            shieldPct: selected.maxShield > 0 ? Math.round((selected.shield / selected.maxShield) * 100) : 0,
            aiState: selected.aiState,
            telegraphing: selected.telegraphActive,
            bossPhase: selected.archetype === 'boss_archon' ? selected.bossPhase : undefined,
            components:
              selected.components.length > 0
                ? selected.components.map((c) => ({
                    id: c.id,
                    label: c.label,
                    hpPct: Math.round((c.hp / Math.max(1, c.maxHp)) * 100),
                    destroyed: c.destroyed,
                  }))
                : undefined,
          }
        : null,
      incomingMissileWarning,
      incomingMissileDistance: Math.round(incomingMissileDistance),
      threatTelegraph: this.enemies.some((e) => !e.isFriendly && e.telegraphActive),
      inStormHazard: this.inStormHazard,
      hitMarkerTimer: this.hitMarkerTimer,
      killBanner: this.killBanner,
      radioMessage: this.radioMessage,
      damageFlash: clamp(this.vitals.damageFlashTimer / 0.28, 0, 1),
      score: Math.round(this.score),
      kills: this.kills,
      elapsedSec: Math.round(this.elapsedMissionSec),
      waveIndex: this.firedWaves.size,
      totalWaves: this.activeMission.waves.length,
      objectives: this.objectives.map((o) => ({ ...o })),
      missionId: this.activeMission.id,
      missionTitle: this.activeMission.title,
      cameraMode: this.profile.settings.cameraMode,
      projections,
      radarContacts,
      structureAlert: defended
        ? { name: defended.name, hpPct: Math.round((defended.hp / Math.max(1, defended.maxHp)) * 100) }
        : null,
      tutorialHint,
    };

    this.callbacks.onHudUpdate(snapshot);
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera) return;
    this.width = Math.max(320, this.container.clientWidth || window.innerWidth);
    this.height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebglStatus(true, false);
  };

  private handleContextRestored = (): void => {
    this.callbacks.onWebglStatus(false, false);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = clamp((now - this.lastTimeMs) / 1000, 0.001, 0.05);
      this.lastTimeMs = now;

      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      } else {
        this.accumulator += rawDt;
        let steps = 0;
        while (this.accumulator >= FIXED_DT && steps < 4) {
          this.stepSimulation(FIXED_DT);
          this.accumulator -= FIXED_DT;
          steps++;
        }
      }

      this.updateVisuals(rawDt);
      this.renderer.render(this.scene, this.camera);

      this.hudEmitTimer += rawDt;
      if (this.mode === 'playing' && this.hudEmitTimer >= 0.095) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver?.disconnect();
    this.input.detach();
    this.audio.dispose();
    this.textures?.dispose();
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}

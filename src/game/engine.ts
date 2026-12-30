import * as THREE from 'three';
import { assignAttackTokens, createEnemyEntity, ENEMY_SPECS, stepEnemyAI } from './ai';
import {
  createAtmosphere,
  createSkyDome,
  patchAerialMaterial,
  type Atmosphere,
  type AtmosphereParams,
} from './atmosphere';
import { SoundEngine } from './audio';
import {
  applyDirectionalDamage,
  checkOrientedGateCrossing,
  findNearestLiveComponentWithin,
  getComponentWorldPosition,
  segmentPointDistanceSq,
  splitComponentAndHullDamage,
  testSweptComponentHit,
} from './collision';
import { createParticleMeshes, type ParticleKind, type ParticleMeshes } from './effects';
import { buildMissionLandmarks, type MissionLandmarks } from './environment';
import {
  clamp,
  createInitialAircraftState,
  DEFAULT_FLIGHT_PARAMS,
  getAircraftForward,
  getAircraftRight,
  getAircraftUp,
  inverseRotateVecByQuat,
  NEUTRAL_WEATHER,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  quatSlerp,
  stepFlightPhysics,
  vecDot,
  vecNormalize,
} from './flight';
import { computeScreenAnchor } from './hud';
import { FlightInputHub } from './input';
import {
  computeFormationOffset,
  computeKillChain,
  computeMissionScoreBonus,
  createDirectorState,
  evaluateMissionWaves,
  evaluateObjectiveGraph,
  KILL_CHAIN_WINDOW_SEC,
  sampleWeather,
  type DirectorState,
} from './missionDirector';
import { getMissionById, MISSIONS } from './missions';
import {
  buildEnemyMesh,
  buildStructureMesh,
  buildVX9Wraith,
  buildWraithCockpit,
  type CockpitRig,
  type EnemyMeshRig,
  type PlayerJetRig,
} from './models';
import { createPostFx, type PostFx } from './postfx';
import { detectGpuInfo, ResolutionScaler, type GpuInfo, type PerformanceSnapshot } from './performance';
import { computeEffectiveStats, computeMedal } from './profile';
import { computeReplayKoTumble, ReplayRecorder, type ReplayFrame } from './replay';
import { createSeededRng } from './rng';
import { buildTerrainData, createTerrainSpec, type TerrainData } from './terrain';
import {
  createProceduralTextures,
  updateLiveMfds,
  type ProceduralTexturePack,
} from './textures';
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
  ReplayCameraMode,
  ReplayUiState,
  StructureEntity,
  Vec3,
  VitalState,
  WeaponState,
  WeatherSample,
  WingmanCommand,
} from './types';
import {
  buildRwrThreats,
  computeGunInterceptTime,
  computeLeadPoint,
  createInitialWeaponState,
  stepMissileGuidance,
  updateMissileLock,
  updateWeaponCooldowns,
  WEAPON_SPECS,
} from './weapons';
import { buildWorld, type WorldBuild } from './world';

const FIXED_DT = 1 / 60;
const HUD_EMIT_INTERVAL = 1 / 30;
const MAX_PROJECTILES = 140;
const MAX_MISSILES = 24;
const MAX_FLARES = 20;
const MAX_PARTICLES = 900;

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
  kind: ParticleKind;
  grow: number;
  alpha: number;
}

interface HudPopup {
  id: number;
  text: string;
  x: number;
  y: number;
  ttl: number;
  maxTtl: number;
  tone: 'score' | 'shield' | 'info';
}

interface ShockwaveSlot {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxRadius: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onReplayState?: (state: ReplayUiState) => void;
  onGameOver: (summary: DebriefSummary, creditsEarned: number) => void;
  onWebglStatus: (lost: boolean, unavailable: boolean) => void;
  onPauseRequest: () => void;
  onCameraCycle: (mode: CameraMode) => void;
  onMuteToggle: () => void;
}

/**
 * Releases GPU buffers held by a detached rig: geometries and materials owned by the rig
 * are disposed (textures referenced by materials are shared and left untouched).
 */
function disposeObject3DResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => materials.add(m));
      } else {
        materials.add(mesh.material);
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material;
    if (mat instanceof THREE.MeshStandardMaterial) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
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
  private gpuInfo: GpuInfo = { tier: 'mid', software: false, renderer: 'Unknown', vendor: '', maxTextureSize: 0 };
  private isSoftwareGl = false;
  private scaler = new ResolutionScaler();
  private baseRatio = 1;
  private effectiveRatio = 1;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private atmosphere!: Atmosphere;
  private skyDome!: THREE.Mesh;
  private world: WorldBuild | null = null;
  private landmarks: MissionLandmarks | null = null;
  private terrain: TerrainData | null = null;
  private postFx: PostFx | null = null;
  private postAllowed = false;
  private defeatReason = 'Aircraft hull integrity lost over the Veyra Expanse.';
  private playerRig!: PlayerJetRig;
  private cockpitRig!: CockpitRig;
  private enemyGroup = new THREE.Group();
  private structureGroup = new THREE.Group();
  private lightningGroup = new THREE.Group();

  private projInstanced!: THREE.InstancedMesh;
  private missileGroup = new THREE.Group();
  private flareGroup = new THREE.Group();
  private replayMissileGroup = new THREE.Group();
  private replayEnemyGroup = new THREE.Group();
  private particleMeshes!: ParticleMeshes;

  private missileGeo = new THREE.CylinderGeometry(0.45, 0.55, 5.2, 6).rotateX(Math.PI / 2);
  private missileFriendlyMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  private missileEnemyMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  private flareGeo = new THREE.SphereGeometry(2.4, 8, 8);
  private flareMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  private shockwaveGeo = new THREE.RingGeometry(0.78, 1, 40);
  private shockwaves: ShockwaveSlot[] = [];
  private shockwaveGroup = new THREE.Group();

  private enemyRigs = new Map<string, EnemyMeshRig>();
  private replayEnemyRigs = new Map<string, EnemyMeshRig>();
  private enemyComponentIds = new Map<string, string[]>();
  private missileMeshes = new Map<number, THREE.Mesh>();
  private replayMissileMeshes = new Map<number, THREE.Mesh>();
  private flareMeshes = new Map<number, THREE.Mesh>();
  private structureMeshes = new Map<string, THREE.Group>();
  private hazardMeshes = new Map<string, THREE.Group>();
  private telegraphBeams = new Map<string, THREE.Mesh>();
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
  // Visual-only RNG (shake, flare sparks) so render-frame timing never advances simulation rolls
  private visualRng = createSeededRng(7919);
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
  private bossSpawned = false;
  private director: DirectorState = createDirectorState();
  private replay = new ReplayRecorder();
  private replayUiTimer = 0;
  private replayFrameCache: ReplayFrame | null = null;
  private weather: WeatherSample = NEUTRAL_WEATHER;
  private wingmanCommand: WingmanCommand = 'engage_nearest';
  private lastMfdUpdate = 0;
  private lastHudSnapshot: HudSnapshot | null = null;
  private passedRings = new Set<string>();
  private wrongDirWarnCooldown = 0;
  private score = 0;
  private kills = 0;
  private killChain = 0;
  private killChainTimer = 0;
  private popups: HudPopup[] = [];
  private nextPopupId = 1;
  private missileKills = 0;
  private evasionScore = 0;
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
  private extracted = false;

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
      if (this.mode === 'replay') {
        const order: ReplayCameraMode[] = ['chase', 'cockpit', 'orbit'];
        const next = order[(order.indexOf(this.replay.camera) + 1) % order.length];
        this.setReplayCamera(next);
        return;
      }
      const order: CameraMode[] = ['cockpit', 'chase', 'wing', 'tactical', 'orbit'];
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
      prevPosition: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 },
      prevQuaternion: { x: 0, y: 0, z: 0, w: 1 },
      speed: 0,
      maxSpeed: 440,
      boostTime: WEAPON_SPECS.missile.boostDurationSec,
      turnRate: WEAPON_SPECS.missile.turnRate,
      navConstant: WEAPON_SPECS.missile.navConstant,
      targetId: null,
      prevLosDir: null,
      spoofedByFlareId: null,
      checkedFlareIds: [],
      damage: 82,
      life: 0,
      maxLife: 6.4,
      seekerRange: WEAPON_SPECS.missile.seekerRange,
      seekerFovCos: 0.4,
      proximityRadius: 15,
      trailTimer: 0,
      missed: false,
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
      kind: 'glow' as ParticleKind,
      grow: 0,
      alpha: 1,
    }));
  }

  private initRenderer(): boolean {
    try {
      this.gpuInfo = detectGpuInfo();
      this.isSoftwareGl = this.gpuInfo.software;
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
      // Kept only to enable three's USE_FOG define; aerial perspective is applied through
      // patchAerialMaterial so every surface fades into the same sky-coloured haze.
      this.scene.fog = new THREE.FogExp2(0x6f7f99, 0.0001);

      this.atmosphere = createAtmosphere(this.renderer);

      this.camera = new THREE.PerspectiveCamera(68, this.width / this.height, 0.15, 40000);
      this.scene.add(this.camera);

      this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

      // Physically based sky rendered at the far plane (baked per mission mood)
      this.skyDome = createSkyDome(this.atmosphere.uniforms, this.atmosphere.hdr);
      this.scene.add(this.skyDome);

      // Sun light (+ hemisphere fallback when HDR environment maps are unavailable)
      this.hemiLight = new THREE.HemisphereLight(0x6ba5d8, 0x5c4738, 0);
      this.scene.add(this.hemiLight);
      this.sunLight = new THREE.DirectionalLight(0xffd292, Math.PI);
      this.sunLight.position.set(1600, 900, -1800);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.06;
      const shadowCam = this.sunLight.shadow.camera;
      shadowCam.left = -42;
      shadowCam.right = 42;
      shadowCam.top = 42;
      shadowCam.bottom = -42;
      shadowCam.near = 20;
      shadowCam.far = 700;
      shadowCam.updateProjectionMatrix();
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);
      for (const m of [this.missileFriendlyMat, this.missileEnemyMat, this.flareMat]) {
        patchAerialMaterial(m, this.atmosphere.uniforms);
      }

      // Terrain, ocean, clouds and landmarks are built inside loadMissionWorld

      // Player exterior jet & cockpit interior
      this.playerRig = buildVX9Wraith(this.textures, this.isSoftwareGl);
      this.scene.add(this.playerRig.root);
      this.patchAerialTree(this.playerRig.root);
      enableShadows(this.playerRig.root);
      this.cockpitRig = buildWraithCockpit(this.textures);
      this.camera.add(this.cockpitRig.root);
      this.cockpitRig.root.visible = false;

      // Dynamic groups
      this.scene.add(this.enemyGroup);
      this.scene.add(this.structureGroup);
    this.scene.add(this.lightningGroup);
    this.scene.add(this.shockwaveGroup);
    this.scene.add(this.missileGroup);
    this.scene.add(this.flareGroup);
      this.replayEnemyGroup.visible = false;
      this.replayMissileGroup.visible = false;
      this.scene.add(this.replayEnemyGroup);
      this.scene.add(this.replayMissileGroup);

      // Instanced projectile tracers
      const projGeo = new THREE.BoxGeometry(0.55, 0.55, 16);
      const projMat = patchAerialMaterial(new THREE.MeshBasicMaterial({ color: 0xffffff }), this.atmosphere.uniforms);
      this.projInstanced = new THREE.InstancedMesh(projGeo, projMat, MAX_PROJECTILES);
      this.projInstanced.frustumCulled = false;
      this.projInstanced.count = 0;
      this.scene.add(this.projInstanced);

      // Soft sprite batches: additive HDR glows (fire, sparks, engine) and lit smoke
      this.particleMeshes = createParticleMeshes(
        this.atmosphere.uniforms,
        this.atmosphere.hdr,
        this.textures.glowSprite,
        MAX_PARTICLES
      );
      this.scene.add(this.particleMeshes.smoke);
      this.scene.add(this.particleMeshes.glow);

      this.postAllowed =
        this.atmosphere.hdr &&
        (!this.isSoftwareGl || new URLSearchParams(window.location.search).get('post') === '1');
      this.applyQualityPreset(this.profile.settings.quality);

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

  /** Routes every standard/basic material under `root` through the shared aerial perspective. */
  private patchAerialTree(root: THREE.Object3D): void {
    const uniforms = this.atmosphere.uniforms;
    root.traverse((obj) => {
      const mat = (obj as THREE.Mesh).material;
      if (!mat) return;
      const list = Array.isArray(mat) ? mat : [mat];
      for (const m of list) {
        if (m instanceof THREE.ShaderMaterial || m instanceof THREE.PointsMaterial || m instanceof THREE.LineBasicMaterial) {
          continue;
        }
        const flag = m as THREE.Material & { __aerialPatched?: boolean };
        if (flag.__aerialPatched) continue;
        patchAerialMaterial(m, uniforms);
        flag.__aerialPatched = true;
      }
    });
  }

  private applyAtmosphere(mission: MissionDef): AtmosphereParams {
    const params = this.atmosphere.apply(mission.environmentMood);
    const u = this.atmosphere.uniforms;
    const sun = u.uSunDir.value;
    const domeUniforms = (this.skyDome.material as THREE.ShaderMaterial).uniforms;
    domeUniforms.uSunDiskColor.value.copy(u.uSunColor.value).multiplyScalar(45);
    domeUniforms.uStars.value = params.stars;

    this.sunLight.position.copy(sun).multiplyScalar(2400);
    this.sunLight.color.copy(u.uSunColor.value);
    this.sunLight.intensity = Math.PI;

    if (this.atmosphere.hdr) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const env = pmrem.fromEquirectangular(u.uSkyTex.value).texture;
      this.scene.environment?.dispose();
      this.scene.environment = env;
      this.scene.environmentIntensity = 1.0;
      pmrem.dispose();
      this.hemiLight.intensity = 0;
    } else {
      this.scene.environment = null;
      this.hemiLight.color.setRGB(0.35, 0.5, 0.8);
      this.hemiLight.groundColor.setRGB(0.08, 0.12, 0.16);
      this.hemiLight.intensity = 2.2;
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(params.fogTint);
      this.scene.fog.density = params.fogDensity;
    }
    return params;
  }

  private computeBaseRatio(preset: QualityPreset): number {
    if (this.isSoftwareGl) return 1;
    const dpr = window.devicePixelRatio || 1;
    let ratio = preset === 'performance' ? Math.min(dpr, 1.0) : preset === 'balanced' ? Math.min(dpr, 1.5) : Math.min(dpr, 2.0);
    if (this.gpuInfo.tier === 'low') ratio = Math.min(ratio, 1.25);
    else if (this.gpuInfo.tier === 'mid') ratio = Math.min(ratio, 1.5);
    return ratio;
  }

  private applyRenderScale(): void {
    if (!this.renderer) return;
    this.effectiveRatio = this.baseRatio * this.scaler.getScale();
    this.renderer.setPixelRatio(this.effectiveRatio);
    this.postFx?.setSize(this.width, this.height, this.effectiveRatio);
  }

  public getPerformance(): PerformanceSnapshot {
    return {
      fps: this.scaler.getFps(),
      frameMs: this.scaler.getFrameMs(),
      scale: this.scaler.getScale(),
      baseRatio: this.baseRatio,
      effectiveRatio: this.effectiveRatio,
      tier: this.gpuInfo.tier,
      renderer: this.gpuInfo.renderer,
      autoScale: this.scaler.getOptions().enabled,
    };
  }

  public applyQualityPreset(preset: QualityPreset): void {
    if (!this.renderer) return;
    const ratio = this.computeBaseRatio(preset);
    this.baseRatio = ratio;
    const shadows = !this.isSoftwareGl && preset === 'high';
    const shadowChanged = this.renderer.shadowMap.enabled !== shadows;
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.sunLight) this.sunLight.castShadow = shadows;
    if (shadowChanged && this.scene) {
      this.scene.traverse((obj) => {
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => (m.needsUpdate = true));
        else if (mat) mat.needsUpdate = true;
      });
    }
    const wantPost = this.postAllowed && preset !== 'performance' && Boolean(this.scene);
    if (wantPost && !this.postFx) {
      this.postFx = createPostFx(this.renderer, this.scene, this.camera, this.width, this.height, ratio);
    } else if (!wantPost && this.postFx) {
      this.postFx.dispose();
      this.postFx = null;
    }
    const params = new URLSearchParams(window.location.search);
    const autoScale =
      this.profile.settings.dynamicResolution &&
      (this.isSoftwareGl ? params.get('scale') === '1' : params.get('scale') !== '0');
    const minScale = this.gpuInfo.tier === 'low' ? 0.5 : this.gpuInfo.tier === 'high' ? 0.7 : 0.6;
    const targetMs = this.gpuInfo.tier === 'high' ? 16 : this.gpuInfo.tier === 'low' ? 19 : 17.5;
    this.scaler.configure({
      enabled: autoScale,
      minScale,
      maxScale: 1,
      step: 0.1,
      targetMs,
      cooldownSec: 1.5,
      warmupSec: 2.0,
    });
    this.scaler.reset();
    this.applyRenderScale();
  }

  public syncProfile(profile: PilotProfile): void {
    const qualityChanged = this.profile.settings.quality !== profile.settings.quality;
    const scalingChanged = this.profile.settings.dynamicResolution !== profile.settings.dynamicResolution;
    this.profile = profile;
    this.audio.setConfig(profile.settings.audioVolume, profile.settings.muted, profile.settings.musicEnabled);
    if (qualityChanged || scalingChanged) this.applyQualityPreset(profile.settings.quality);
  }

  public setMode(mode: GameModeState): void {
    this.mode = mode;
    if (mode === 'paused' || mode === 'title' || mode === 'gameover') {
      this.input.clearAll();
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
    if (mode === 'paused') {
      this.emitHud();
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
    this.scaler.reset();
    this.mode = 'playing';
    this.input.clearAll();
    this.updateVisuals(0.016, 1);
    this.emitHud();
  }

  public previewMission(missionId: MissionId): void {
    const mission = getMissionById(missionId);
    this.activeMission = mission;
    this.loadMissionWorld(mission, true);
  }

  private clearShockwaves(): void {
    for (const sw of this.shockwaves) {
      this.shockwaveGroup.remove(sw.mesh);
      sw.material.dispose();
    }
    this.shockwaves = [];
  }

  private spawnShockwave(pos: Vec3, colorHex: number, maxRadius: number, duration = 0.45): void {
    const material = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.shockwaveGeo, material);
    mesh.position.set(pos.x, pos.y, pos.z);
    mesh.scale.setScalar(1);
    // Face the camera so the ring always reads as a shockwave, whatever the view angle
    mesh.quaternion.copy(this.camera.quaternion);
    this.shockwaveGroup.add(mesh);
    this.shockwaves.push({ mesh, material, life: duration, maxLife: duration, maxRadius });
    if (this.shockwaves.length > 10) {
      const oldest = this.shockwaves.shift()!;
      this.shockwaveGroup.remove(oldest.mesh);
      oldest.material.dispose();
    }
  }

  private spawnPopup(pos: Vec3, text: string, tone: HudPopup['tone'] = 'score'): void {
    this._vec3.set(pos.x, pos.y, pos.z).project(this.camera);
    const inFront = this._vec3.z >= -1 && this._vec3.z <= 1;
    const x = inFront ? clamp((this._vec3.x + 1) * 0.5, 0.12, 0.88) : 0.5;
    const y = inFront ? clamp((1 - this._vec3.y) * 0.5, 0.2, 0.78) : 0.42;
    this.popups.push({ id: this.nextPopupId++, text, x, y, ttl: 1.15, maxTtl: 1.15, tone });
    if (this.popups.length > 8) this.popups.shift();
  }

  private clearReplayMeshes(): void {
    this.replayEnemyRigs.forEach((rig) => {
      this.replayEnemyGroup.remove(rig.root);
      disposeObject3DResources(rig.root);
    });
    this.replayEnemyRigs.clear();
    this.replayMissileMeshes.forEach((m) => this.replayMissileGroup.remove(m));
    this.replayMissileMeshes.clear();
  }

  private clearDynamicMeshes(): void {
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.dispose();
      this.world = null;
    }
    if (this.landmarks) {
      this.scene.remove(this.landmarks.group);
      this.landmarks.dispose();
      this.landmarks = null;
    }
    this.terrain = null;
    this.clearReplayMeshes();
    this.enemyRigs.forEach((rig) => {
      this.enemyGroup.remove(rig.root);
      disposeObject3DResources(rig.root);
    });
    this.enemyRigs.clear();
    this.enemyComponentIds.clear();
    this.structureMeshes.forEach((m) => {
      this.structureGroup.remove(m);
      disposeObject3DResources(m);
    });
    this.structureMeshes.clear();
    this.hazardMeshes.forEach((m) => {
      this.structureGroup.remove(m);
      disposeObject3DResources(m);
    });
    this.hazardMeshes.clear();
    this.telegraphBeams.forEach((b) => {
      this.structureGroup.remove(b);
      disposeObject3DResources(b);
    });
    this.telegraphBeams.clear();
    this.missileMeshes.forEach((m) => this.missileGroup.remove(m));
    this.missileMeshes.clear();
    this.flareMeshes.forEach((m) => this.flareGroup.remove(m));
    this.flareMeshes.clear();
    this.lightningBolts.forEach((b) => {
      b.line.geometry.dispose();
      this.lightningGroup.remove(b.line);
    });
    this.lightningBolts = [];
  }

  private loadMissionWorld(mission: MissionDef, isTitlePreview: boolean): void {
    this.clearDynamicMeshes();
    const atmParams = this.applyAtmosphere(mission);
    this.terrain = buildTerrainData(createTerrainSpec(mission.id, mission.seed));
    this.world = buildWorld(this.terrain, this.atmosphere.uniforms, atmParams, this.atmosphere.hdr);
    this.scene.add(this.world.group);
    this.landmarks = buildMissionLandmarks(mission, this.atmosphere.uniforms, this.textures);
    this.scene.add(this.landmarks.group);
    this.defeatReason = 'Aircraft hull integrity lost over the Veyra Expanse.';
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
    this.bossSpawned = false;
    this.enemyGroup.visible = true;
    this.missileGroup.visible = true;
    this.flareGroup.visible = true;
    this.replayEnemyGroup.visible = false;
    this.replayMissileGroup.visible = false;
    this.director = createDirectorState();
    this.replay.reset();
    this.replayFrameCache = null;
    this.callbacks.onReplayState?.(this.replay.getUiState());
    this.weather = sampleWeather(mission.id, this.aircraft.position, [], 0);
    this.wingmanCommand = 'engage_nearest';
    this.passedRings.clear();
    this.wrongDirWarnCooldown = 0;
    this.score = 0;
    this.kills = 0;
    this.killChain = 0;
    this.killChainTimer = 0;
    this.popups = [];
    this.clearShockwaves();
    this.missileKills = 0;
    this.evasionScore = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.damageTaken = 0;
    this.elapsedMissionSec = 0;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.defeatDelayTimer = -1;
    this.extracted = false;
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
      unlocked: !o.dependsOn || o.dependsOn.length === 0,
    }));

    this.structures = mission.structures.map((s) => ({
      ...s,
      normal: s.normal ?? { x: 0, y: 0, z: 1 },
      destroyed: false,
      active: s.kind !== 'extraction_gate',
    }));
    this.structures.forEach((st) => {
      const m = buildStructureMesh(st, this.textures, this.terrain?.spec.seaLevel ?? 0);
      m.visible = st.active || st.kind === 'extraction_gate';
      this.patchAerialTree(m);
      this.structureGroup.add(m);
      this.structureMeshes.set(st.id, m);
    });

    this.hazards = mission.hazards.map((h) => ({
      ...h,
      pulseTimer: 2 + this.rng() * 4,
      telegraphTimer: 0,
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
      this.patchAerialTree(grp);
      this.structureGroup.add(grp);
      this.hazardMeshes.set(hz.id, grp);

      if (hz.kind === 'lightning_cell') {
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(3.2, 16, hz.height * 1.15, 8, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.0,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        beam.position.set(hz.position.x, hz.position.y, hz.position.z);
        this.patchAerialTree(beam);
        this.structureGroup.add(beam);
        this.telegraphBeams.set(hz.id, beam);
      }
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
      const initQ = new THREE.Quaternion(
        this.aircraft.quaternion.x,
        this.aircraft.quaternion.y,
        this.aircraft.quaternion.z,
        this.aircraft.quaternion.w
      );
      const fwd0 = getAircraftForward(this.aircraft.quaternion);
      const up0 = getAircraftUp(this.aircraft.quaternion);
      const right0 = getAircraftRight(this.aircraft.quaternion);
      const p0 = this.aircraft.position;
      const mode0 = this.profile.settings.cameraMode;
      if (mode0 === 'wing') {
        this.camPosCurrent.set(
          p0.x + right0.x * 15 - fwd0.x * 9 + up0.x * 4,
          p0.y + right0.y * 15 - fwd0.y * 9 + up0.y * 4,
          p0.z + right0.z * 15 - fwd0.z * 9 + up0.z * 4
        );
      } else if (mode0 === 'tactical') {
        this.camPosCurrent.set(p0.x, p0.y + 185, p0.z + 125);
      } else {
        this.camPosCurrent.set(
          p0.x - fwd0.x * 23 + up0.x * 6.5,
          p0.y - fwd0.y * 23 + up0.y * 6.5,
          p0.z - fwd0.z * 23 + up0.z * 6.5
        );
      }
      this.camQuatCurrent.copy(initQ);
      this.evaluateWaves(0);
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
    if (archetype === 'boss_archon') {
      this.bossSpawned = true;
    }
    const compIds = entity.components.map((c) => c.id);
    this.enemyComponentIds.set(id, compIds);
    const rig = buildEnemyMesh(archetype, this.textures, isFriendly, compIds);
    rig.root.position.set(pos.x, pos.y, pos.z);
    this.patchAerialTree(rig.root);
    enableShadows(rig.root);
    this.enemyGroup.add(rig.root);
    this.enemyRigs.set(id, rig);

    if (!isFriendly && !this.selectedTargetId) {
      this.selectedTargetId = id;
    }
  }

  private evaluateWaves(dt: number): void {
    const ready = evaluateMissionWaves(
      this.activeMission,
      this.director,
      this.elapsedMissionSec,
      this.kills,
      this.objectives,
      dt
    );
    for (const wave of ready) {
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
          // 2-D horizontal formation disc + altitude layer so wave members never stack on a line.
          const offset = computeFormationOffset(angle, spread);
          const spawnPos: Vec3 = {
            x: this.aircraft.position.x + fwd.x * (dist + offset.depth) + right.x * offset.lateral,
            y: clamp(
              this.aircraft.position.y + group.altitudeOffset + offset.vertical + (this.rng() - 0.5) * 60,
              260,
              1650
            ),
            z: this.aircraft.position.z + fwd.z * (dist + offset.depth) + right.z * offset.lateral,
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
    slot.prevPosition = { ...pos };
    slot.quaternion = { ...quat };
    slot.prevQuaternion = { ...quat };
    const fwd = getAircraftForward(quat);
    slot.speed = initialSpeed;
    slot.maxSpeed = friendly ? WEAPON_SPECS.missile.maxSpeed : 285;
    slot.boostTime = friendly ? WEAPON_SPECS.missile.boostDurationSec : 1.15;
    slot.turnRate = friendly ? WEAPON_SPECS.missile.turnRate : 1.62;
    slot.navConstant = friendly ? WEAPON_SPECS.missile.navConstant : 2.8;
    slot.velocity = { x: fwd.x * initialSpeed, y: fwd.y * initialSpeed, z: fwd.z * initialSpeed };
    slot.targetId = targetId;
    slot.prevLosDir = null;
    slot.spoofedByFlareId = null;
    slot.checkedFlareIds = [];
    slot.damage = friendly ? WEAPON_SPECS.missile.damage : 30;
    slot.life = 0;
    slot.maxLife = friendly ? WEAPON_SPECS.missile.maxLife : 5.4;
    slot.seekerRange = friendly ? WEAPON_SPECS.missile.seekerRange : 1450;
    slot.seekerFovCos = friendly ? 0.35 : 0.45;
    slot.proximityRadius = friendly ? WEAPON_SPECS.missile.proximityRadius : 16;
    slot.trailTimer = 0;
    slot.missed = false;
    if (friendly && ownerId === 'player') {
      this.replay.recordEvent(this.elapsedMissionSec, 'missile_launch', 'MSL LAUNCH');
    }

    const mesh = new THREE.Mesh(
      this.missileGeo,
      friendly ? this.missileFriendlyMat : this.missileEnemyMat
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

    const mesh = new THREE.Mesh(this.flareGeo, this.flareMat);
    mesh.position.set(pos.x, pos.y, pos.z);
    this.flareGroup.add(mesh);
    this.flareMeshes.set(slot.id, mesh);
  }

  private spawnBurst(
    pos: Vec3,
    count: number,
    colorHex: number,
    speed: number,
    scale = 1.6,
    kind: ParticleKind = 'glow',
    grow = 0,
    life = 0,
    alpha = 1
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.nextParticleIndex % MAX_PARTICLES];
      this.nextParticleIndex = (this.nextParticleIndex + 1) % MAX_PARTICLES;
      p.active = true;
      p.pos.set(pos.x, pos.y, pos.z);
      p.vel.set(
        (this.rng() - 0.5) * speed,
        (this.rng() - 0.5) * speed,
        (this.rng() - 0.5) * speed
      );
      p.life = 0;
      p.maxLife = life > 0 ? life * (0.7 + this.rng() * 0.6) : 0.35 + this.rng() * 0.45;
      p.scale = scale * (0.65 + this.rng() * 0.9);
      p.color.setHex(colorHex);
      p.kind = kind;
      p.grow = grow;
      p.alpha = alpha;
    }
  }

  /** Layered explosion: white-hot core, fireball, lingering smoke and long-lived sparks. */
  private spawnExplosion(pos: Vec3, size: number, smoke = 1): void {
    this.spawnBurst(pos, Math.round(8 * size), 0xfff1c9, 60 * size, 5.5 * size, 'glow', 0, 0.55);
    this.spawnBurst(pos, Math.round(12 * size), 0xff8a1e, 150 * size, 4.2 * size, 'glow', 0, 0.8);
    this.spawnBurst(pos, Math.round(8 * size), 0x2a2f38, 46 * size, 5.0 * size, 'smoke', 1.5, 2.6, 0.75 * smoke);
    this.spawnBurst(pos, Math.round(10 * size), 0xffc46b, 230 * size, 0.9 * size, 'glow', 0, 1.5);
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
        this.finishMission(false, this.defeatReason);
      }
      return;
    }

    this.elapsedMissionSec += dt;
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.killBannerTimer > 0) {
      this.killBannerTimer -= dt;
      if (this.killBannerTimer <= 0) this.killBanner = null;
    }
    if (this.killChainTimer > 0) {
      this.killChainTimer -= dt;
      if (this.killChainTimer <= 0) {
        this.killChainTimer = 0;
        this.killChain = 0;
      }
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      this.popups[i].ttl -= dt;
      if (this.popups[i].ttl <= 0) this.popups.splice(i, 1);
    }
    if (this.radioTimer > 0) {
      this.radioTimer -= dt;
      if (this.radioTimer <= 0) this.radioMessage = null;
    }
    this.wrongDirWarnCooldown = Math.max(0, this.wrongDirWarnCooldown - dt);

    const eff = computeEffectiveStats(this.profile);
    const input = this.input.sample(this.profile.settings, dt);
    if (input.cycleTarget) this.cycleTarget();
    if (input.wingmanCommand) this.setWingmanCommand(input.wingmanCommand);

    // Sample deterministic weather (wind shear, turbulence, cloud visibility, ion interference)
    this.weather = sampleWeather(this.activeMission.id, this.aircraft.position, this.hazards, this.simTime);

    // Update flight physics with pilot upgrade modifiers and weather sample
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
      dt,
      this.weather
    );

    // Terrain impact: flying into an island or mountain ridge destroys the aircraft
    if (this.terrain && this.vitals.alive) {
      const p = this.aircraft.position;
      const ground = Math.max(this.terrain.sampleHeight(p.x, p.z), this.terrain.spec.seaLevel);
      if (p.y < ground + 2.5) {
        this.vitals.hull = 0;
        this.vitals.alive = false;
        this.defeatDelayTimer = 0.65;
        this.defeatReason = 'Terrain impact over the Veyra Expanse.';
        this.spawnExplosion(p, 1.8, 1.4);
        this.shakeTrauma = 1;
        this.audio.playExplosion(true);
        this.replay.recordEvent(this.elapsedMissionSec, 'damage', 'TERRAIN IMPACT');
        return;
      }
    }

    // Shield regeneration & shield burst
    this.vitals.shieldRegenDelay = Math.max(0, this.vitals.shieldRegenDelay - dt);
    this.vitals.damageFlashTimer = Math.max(0, this.vitals.damageFlashTimer - dt);
    if (this.weapons.shieldBurstActiveTimer > 0) {
      this.vitals.shield = Math.min(this.vitals.maxShield, this.vitals.shield + WEAPON_SPECS.shieldBurst.regenPerSec * dt);
    } else if (this.vitals.shieldRegenDelay <= 0 && this.vitals.shield < this.vitals.maxShield) {
      this.vitals.shield = Math.min(this.vitals.maxShield, this.vitals.shield + 4.2 * dt);
    }

    // Update weapons (with ion interference penalty)
    updateWeaponCooldowns(this.weapons, dt, eff.cannonHeatCapMult, this.weather.ionInterference);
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
      eff.lockSpeedMult,
      this.weather.ionInterference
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
      // The round's real world speed is muzzle speed plus the jet's own forward speed; the HUD
      // lead pip already uses it, so the aim assist must use the same value or shots land short.
      const sp = WEAPON_SPECS.cannon.muzzleSpeed + this.aircraft.airspeed * 0.45;
      // Subtle optional aim magnetism inside a forgiving nose cone
      if (this.profile.settings.aimAssist && selectedEnemy && !selectedEnemy.cloakActive) {
        const lead = computeLeadPoint(muzzlePos, selectedEnemy.position, selectedEnemy.velocity, sp, 2.0);
        const toLead = vecNormalize({ x: lead.x - muzzlePos.x, y: lead.y - muzzlePos.y, z: lead.z - muzzlePos.z });
        if (vecDot(fwd, toLead) > 0.955) {
          shotDir = toLead;
        }
      }
      const spread = WEAPON_SPECS.cannon.spreadRad;
      const up = getAircraftUp(this.aircraft.quaternion);
      const jx = (this.rng() - 0.5) * spread;
      const jy = (this.rng() - 0.5) * spread;
      const finalDir = vecNormalize({
        x: shotDir.x + right.x * jx + up.x * jy,
        y: shotDir.y + right.y * jx + up.y * jy,
        z: shotDir.z + right.z * jx + up.z * jy,
      });
      this.spawnProjectile(
        'player',
        true,
        'cannon',
        muzzlePos,
        { x: finalDir.x * sp, y: finalDir.y * sp, z: finalDir.z * sp },
        WEAPON_SPECS.cannon.damage,
        WEAPON_SPECS.cannon.shieldMultiplier,
        WEAPON_SPECS.cannon.maxLife,
        WEAPON_SPECS.cannon.radius
      );
      this.spawnBurst(muzzlePos, 2, 0xfef08a, 42, 0.95);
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
      this.spawnBurst(muzzlePos, 14, 0x22d3ee, 130, 1.9);
      this.spawnBurst(muzzlePos, 8, 0xe0f2fe, 75, 1.3);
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
      this.spawnBurst(launchPos, 7, 0xfef3c7, 62, 1.45);
      this.spawnBurst(launchPos, 5, 0x94a3b8, 35, 1.6);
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
        const fPos = {
          x: this.aircraft.position.x + right.x * offset,
          y: this.aircraft.position.y - 1.5,
          z: this.aircraft.position.z + right.z * offset,
        };
        this.spawnFlare(true, fPos, this.aircraft.velocity);
        this.spawnBurst(fPos, 6, 0xffd166, 55, 1.3);
      }
      this.audio.playFlare();
      this.triggerHaptic(25);
    }

    // Shield Burst ability
    if (input.shieldBurst && this.weapons.shieldBurstCooldown <= 0) {
      this.weapons.shieldBurstCooldown = WEAPON_SPECS.shieldBurst.cooldownSec;
      this.weapons.shieldBurstActiveTimer = WEAPON_SPECS.shieldBurst.durationSec;
      this.vitals.shield = Math.min(this.vitals.maxShield, this.vitals.shield + WEAPON_SPECS.shieldBurst.instantRestore);
      this.spawnBurst(this.aircraft.position, 12, 0x22d3ee, 85, 1.4);
      this.radioMessage = 'Shield overcharge active.';
      this.radioTimer = 2.4;
      this.audio.playIon();
    }

    // Engine afterburner trail & high-G wingtip contrails
    if (this.aircraft.afterburner && this.rng() < 0.45) {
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
    if ((Math.abs(this.aircraft.gLoad) > 3.2 || this.aircraft.afterburner) && this.rng() < 0.32) {
      for (const side of [-1, 1]) {
        this.spawnBurst(
          {
            x: this.aircraft.position.x + right.x * side * 6.8 - fwd.x * 2.4,
            y: this.aircraft.position.y + right.y * side * 6.8 - fwd.y * 2.4,
            z: this.aircraft.position.z + right.z * side * 6.8 - fwd.z * 2.4,
          },
          1,
          0xdbeafe,
          3.5,
          0.65
        );
      }
    }

    // Update hazards (lightning telegraphs, strikes & ion storms)
    this.inStormHazard = false;
    for (const hz of this.hazards) {
      hz.pulseTimer -= dt;
      hz.activeFlash = Math.max(0, hz.activeFlash - dt);
      if (hz.kind === 'lightning_cell') {
        if (hz.telegraphTimer > 0) {
          hz.telegraphTimer -= dt;
          if (hz.telegraphTimer <= 0) {
            hz.activeFlash = 0.35;
            hz.pulseTimer = 4.5 + this.rng() * 5.0;
            this.spawnLightningBolt(hz.position);
          }
        } else if (hz.pulseTimer <= 0) {
          hz.telegraphTimer = 1.15;
        }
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

    // Update structures & oriented ring/extraction plane-crossing checks
    this.updateStructures(dt);

    // Update AI & enemy attack token pool
    const maxTokens = this.profile.settings.difficulty === 'apex' ? 5 : this.profile.settings.difficulty === 'ace' ? 4 : 3;
    assignAttackTokens(this.enemies, maxTokens);

    const alivePlatform = this.structures.find((s) => s.kind === 'platform' && !s.destroyed);
    const liveHarvester = this.structures.find((s) => s.kind === 'harvester' && !s.destroyed);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      let targetPos = this.aircraft.position;
      let targetVel = this.aircraft.velocity;
      let targetHpRatio = clamp(this.vitals.hull / Math.max(1, this.vitals.maxHull), 0, 1);
      if (e.isFriendly) {
        if (this.wingmanCommand === 'regroup') {
          const rightP = getAircraftRight(this.aircraft.quaternion);
          const fwdP = getAircraftForward(this.aircraft.quaternion);
          targetPos = {
            x: this.aircraft.position.x + rightP.x * 48 - fwdP.x * 28,
            y: this.aircraft.position.y + 8,
            z: this.aircraft.position.z + rightP.z * 48 - fwdP.z * 28,
          };
          targetVel = this.aircraft.velocity;
        } else if (this.wingmanCommand === 'attack_target' && selectedEnemy) {
          targetPos = selectedEnemy.position;
          targetVel = selectedEnemy.velocity;
          targetHpRatio = clamp(selectedEnemy.hp / Math.max(1, selectedEnemy.maxHp), 0, 1);
        } else if (this.wingmanCommand === 'cover_me') {
          const threat = this.enemies
            .filter((o) => !o.isFriendly && o.koTimer <= 0)
            .sort((a, b) => {
              const da = Math.hypot(a.position.x - this.aircraft.position.x, a.position.z - this.aircraft.position.z);
              const db = Math.hypot(b.position.x - this.aircraft.position.x, b.position.z - this.aircraft.position.z);
              return da - db;
            })[0];
          if (threat) {
            targetPos = threat.position;
            targetVel = threat.velocity;
            targetHpRatio = clamp(threat.hp / Math.max(1, threat.maxHp), 0, 1);
          }
        } else if (this.wingmanCommand === 'defend_objective' && (alivePlatform || liveHarvester)) {
          const anchor = alivePlatform || liveHarvester!;
          const threat = this.enemies
            .filter((o) => !o.isFriendly && o.koTimer <= 0)
            .sort((a, b) => {
              const da = Math.hypot(a.position.x - anchor.position.x, a.position.z - anchor.position.z);
              const db = Math.hypot(b.position.x - anchor.position.x, b.position.z - anchor.position.z);
              return da - db;
            })[0];
          targetPos = threat ? threat.position : anchor.position;
          targetVel = threat ? threat.velocity : { x: 0, y: 0, z: 0 };
          targetHpRatio = threat
            ? clamp(threat.hp / Math.max(1, threat.maxHp), 0, 1)
            : clamp(anchor.hp / Math.max(1, anchor.maxHp), 0, 1);
        } else {
          const nearestHostile = this.enemies
            .filter((o) => !o.isFriendly && o.koTimer <= 0)
            .sort((a, b) => {
              const da = Math.hypot(a.position.x - e.position.x, a.position.z - e.position.z);
              const db = Math.hypot(b.position.x - e.position.x, b.position.z - e.position.z);
              return da - db;
            })[0];
          if (nearestHostile) {
            targetPos = nearestHostile.position;
            targetVel = nearestHostile.velocity;
            targetHpRatio = clamp(nearestHostile.hp / Math.max(1, nearestHostile.maxHp), 0, 1);
          }
        }
      } else if (alivePlatform && e.id.charCodeAt(e.id.length - 1) % 3 === 0) {
        targetPos = alivePlatform.position;
        targetVel = { x: 0, y: 0, z: 0 };
        targetHpRatio = clamp(alivePlatform.hp / Math.max(1, alivePlatform.maxHp), 0, 1);
      }

      // Check incoming missile aimed at this craft for flare/evasion AI
      const incomingForEnemy = this.missiles.find((m) => m.active && m.targetId === e.id && m.friendly !== Boolean(e.isFriendly));

      const decision = stepEnemyAI(e, targetPos, targetVel, this.enemies, dt, this.simTime, {
        incomingMissilePos: incomingForEnemy?.position ?? null,
        wingmanCommand: e.isFriendly ? this.wingmanCommand : null,
        ionInterference: this.weather.ionInterference,
        targetHpRatio,
        airDensityMult: this.weather.airDensityMult,
        groundHeightAt: this.terrain ? (x: number, z: number) => this.terrain?.sampleHeight(x, z) ?? -1000 : undefined,
      });
      if (decision.bossPhaseChanged) {
        this.radioMessage = `Archon-IX entering Phase ${e.bossPhase}! Watch storm discharges.`;
        this.radioTimer = 4.2;
        this.spawnBurst(e.position, 24, 0xf43f5e, 180, 4.2);
        this.spawnLightningBolt(e.position);
        this.hitstopTimer = 0.06;
        this.shakeTrauma = 0.65;
        this.audio.playExplosion(true);
        this.replay.recordEvent(this.elapsedMissionSec, 'boss_phase', `PHASE ${e.bossPhase}`);
      }
      if (decision.deployFlare) {
        this.spawnFlare(Boolean(e.isFriendly), e.position, e.velocity);
      }

      if (decision.fireProjectile) {
        const spec = ENEMY_SPECS[e.archetype];
        const distToAim = Math.hypot(targetPos.x - e.position.x, targetPos.y - e.position.y, targetPos.z - e.position.z);
        // Lead by the solved intercept time (scaled by track quality) instead of a fixed quarter second.
        const leadTime = computeGunInterceptTime(e.position, targetPos, targetVel, spec.projectileSpeed, e.trackQuality);
        const aimPos = {
          x: targetPos.x + targetVel.x * leadTime,
          y: targetPos.y + targetVel.y * leadTime,
          z: targetPos.z + targetVel.z * leadTime,
        };
        const dir = vecNormalize({
          x: aimPos.x - e.position.x,
          y: aimPos.y - e.position.y,
          z: aimPos.z - e.position.z,
        });
        const sp = spec.projectileSpeed;
        const shots = e.archetype === 'boss_archon' ? (e.bossPhase === 3 ? 3 : 2) : 1;
        // Long-range dispersion: a threat at range without laser accuracy.
        const dispersion = (0.012 + (1 - e.trackQuality) * 0.028) * clamp(distToAim / 800, 0.5, 2.0);
        for (let s = 0; s < shots; s++) {
          const spread = (s - (shots - 1) * 0.5) * 0.08;
          const jx = (this.rng() - 0.5) * dispersion;
          const jy = (this.rng() - 0.5) * dispersion * 0.6;
          const vdir = vecNormalize({ x: dir.x + spread + jx, y: dir.y + jy, z: dir.z - spread * 0.5 });
          this.spawnProjectile(
            e.id,
            Boolean(e.isFriendly),
            e.isFriendly ? 'cannon' : spec.projectileKind,
            { x: e.position.x + dir.x * (e.radius + 4), y: e.position.y, z: e.position.z + dir.z * (e.radius + 4) },
            { x: vdir.x * sp, y: vdir.y * sp, z: vdir.z * sp },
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
          disposeObject3DResources(rig.root);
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

    this.evaluateWaves(dt);
    this.evaluateObjectives();

    // Record bounded replay ring buffer frame (~15 Hz)
    this.replay.maybeRecordFrame(dt, () => ({
      timeSec: this.elapsedMissionSec,
      playerPos: { ...this.aircraft.position },
      playerQuat: { ...this.aircraft.quaternion },
      afterburner: this.aircraft.afterburner,
      rollInput: this.aircraft.controlSurfaceRoll,
      pitchInput: this.aircraft.controlSurfacePitch,
      yawInput: this.aircraft.controlSurfaceYaw,
      throttle: this.aircraft.throttle,
      hullRatio: clamp(this.vitals.hull / Math.max(1, this.vitals.maxHull), 0, 1),
      shieldRatio: clamp(this.vitals.shield / Math.max(1, this.vitals.maxShield), 0, 1),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        archetype: e.archetype,
        isFriendly: Boolean(e.isFriendly),
        pos: { ...e.position },
        quat: { ...e.quaternion },
        hpRatio: clamp(e.hp / Math.max(1, e.maxHp), 0, 1),
        shieldRatio: e.maxShield > 0 ? clamp(e.shield / e.maxShield, 0, 1) : 0,
        cloakActive: e.cloakActive,
        bossPhase: e.bossPhase,
        destroyedComponentIds: e.components.filter((c) => c.destroyed).map((c) => c.id),
        koTimer: e.koTimer,
      })),
      missiles: this.missiles
        .filter((m) => m.active)
        .map((m) => ({
          id: m.id,
          friendly: m.friendly,
          pos: { ...m.position },
          quat: { ...m.quaternion },
          spoofed: m.spoofedByFlareId !== null,
        })),
      projectiles: this.projectiles
        .filter((p) => p.active)
        .slice(0, 28)
        .map((p) => ({
          id: p.id,
          kind: p.kind,
          friendly: p.friendly,
          pos: { ...p.position },
          vel: { ...p.velocity },
        })),
      structures: this.structures.map((st) => ({
        id: st.id,
        destroyed: st.kind === 'relay_ring' ? this.passedRings.has(st.id) : st.destroyed,
        hpRatio: clamp(st.hp / Math.max(1, st.maxHp), 0, 1),
      })),
    }));

    // Update continuous Web Audio synthesizer; combat intensity drives the adaptive score
    const incomingMissile = this.missiles.some((m) => m.active && !m.friendly && m.targetId === 'player');
    let engagedHostiles = 0;
    for (const e of this.enemies) {
      if (e.isFriendly || e.koTimer > 0) continue;
      const d = Math.hypot(e.position.x - this.aircraft.position.x, e.position.z - this.aircraft.position.z);
      if (d < 1500) engagedHostiles++;
    }
    const combatIntensity = clamp(engagedHostiles / 3, 0, 1) * 0.75 + (incomingMissile || this.weapons.lockStatus === 'locked' ? 0.25 : 0);
    this.audio.updateContinuous(
      true,
      clamp(this.aircraft.airspeed / DEFAULT_FLIGHT_PARAMS.maxSpeed, 0, 1),
      this.aircraft.afterburner,
      this.weapons.lockStatus,
      incomingMissile,
      dt,
      combatIntensity
    );
  }

  private updateStructures(dt: number): void {
    const allPrimaryDone = this.objectives
      .filter((o) => !o.optional && o.kind !== 'extract')
      .every((o) => o.completed);

    for (const st of this.structures) {
      if (st.kind === 'relay_ring' && !this.passedRings.has(st.id)) {
        const cross = checkOrientedGateCrossing(this.aircraft.prevPosition, this.aircraft.position, st, 12);
        if (cross.crossed) {
          this.passedRings.add(st.id);
          this.score += 150;
          this.radioMessage = `${st.name} cleared.`;
          this.radioTimer = 2.6;
          this.spawnBurst(st.position, 14, 0x22d3ee, 95, 2.2);
          this.audio.playHit(true);
          this.replay.recordEvent(this.elapsedMissionSec, 'gate_clear', st.name);
          const mesh = this.structureMeshes.get(st.id);
          if (mesh) mesh.visible = false;
        } else if (cross.wrongDirection && this.wrongDirWarnCooldown <= 0) {
          this.wrongDirWarnCooldown = 2.5;
          this.radioMessage = `Reverse transit on ${st.name} - approach from south!`;
          this.radioTimer = 2.8;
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
          const cross = checkOrientedGateCrossing(this.aircraft.prevPosition, this.aircraft.position, st, 22);
          const dist = Math.hypot(
            this.aircraft.position.x - st.position.x,
            this.aircraft.position.y - st.position.y,
            this.aircraft.position.z - st.position.z
          );
          if (cross.crossed || dist < st.radius * 0.72) {
            this.extracted = true;
            this.score += 500;
            this.replay.recordEvent(this.elapsedMissionSec, 'gate_clear', 'EXTRACTED');
            // Sync the objective graph before the debrief is built: evaluation normally runs
            // after this method, which left the extract objective reading incomplete on victory.
            evaluateObjectiveGraph(
              this.objectives,
              this.passedRings.size,
              this.kills,
              this.structures,
              this.bossSpawned,
              this.enemies.some((e) => e.archetype === 'boss_archon' && e.hp > 0),
              this.extracted
            );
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
        // Test against enemy craft & rotated components (swept segment test)
        let hit = false;
        for (const e of this.enemies) {
          if (e.isFriendly || e.koTimer > 0) continue;
          const compHit = testSweptComponentHit(p.prevPosition, p.position, p.radius, e);
          if (compHit) {
            this.damageEnemy(e, p.prevPosition, p.position, p.damage, p.shieldMultiplier, p.ownerId === 'player', false, compHit.id);
            hit = true;
            break;
          }
          const hitRad = e.radius + p.radius;
          if (segmentPointDistanceSq(p.prevPosition, p.position, e.position) <= hitRad * hitRad) {
            this.damageEnemy(e, p.prevPosition, p.position, p.damage, p.shieldMultiplier, p.ownerId === 'player', false, null);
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

      const wasSpoofed = m.spoofedByFlareId !== null;
      stepMissileGuidance(m, targetPos, targetVel, this.flares, dt, this.rng);
      if (!wasSpoofed && m.spoofedByFlareId !== null && !m.friendly && m.ownerId !== 'player') {
        this.evasionScore += 110;
        this.radioMessage = 'Missile spoofed by decoy flares!';
        this.radioTimer = 2.0;
      }
      m.trailTimer += dt;
      if (m.trailTimer > 0.032) {
        m.trailTimer = 0;
        this.spawnBurst(m.position, 1, 0xd8dde4, 5, 2.6, 'smoke', 2.4, 1.9, 0.6);
        this.spawnBurst(m.position, 1, m.friendly ? 0xffb347 : 0xff5fd0, 9, 1.5, 'glow', 0, 0.22);
      }

      let detonate = m.life >= m.maxLife;
      if (!detonate && m.friendly) {
        for (const e of this.enemies) {
          if (e.isFriendly || e.koTimer > 0) continue;
          const d = Math.hypot(m.position.x - e.position.x, m.position.y - e.position.y, m.position.z - e.position.z);
          if (d <= e.radius + m.proximityRadius) {
            // Resolve the proximity blast against the nearest live sub-system so missiles can
            // cripple Archon-IX generators and Guardian defense nodes, not only burn hull.
            const comp = findNearestLiveComponentWithin(e, m.position, m.proximityRadius);
            this.damageEnemy(e, m.prevPosition, m.position, m.damage, 1.25, m.ownerId === 'player', true, comp?.id ?? null);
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
        if (!m.friendly && m.missed) {
          this.evasionScore += 65;
        }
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
    hitPos: Vec3,
    rawDamage: number,
    shieldMult: number,
    fromPlayer: boolean,
    fromMissile: boolean,
    hitComponentId: string | null
  ): void {
    // Apply rotated component hitbox damage first (boss generators / guardian turrets)
    const comp = hitComponentId
      ? e.components.find((c) => c.id === hitComponentId && !c.destroyed)
      : testSweptComponentHit(fromPos, hitPos, 8, e);
    const split = splitComponentAndHullDamage(rawDamage, Boolean(comp));
    if (comp) {
      const worldComp = getComponentWorldPosition(e.position, e.quaternion, comp.offset);
      comp.hp = Math.max(0, comp.hp - split.componentDamage);
      this.spawnBurst(worldComp, 7, 0xf59e0b, 95, 1.8);
      if (comp.hp <= 0) {
        comp.destroyed = true;
        this.score += 450;
        this.spawnPopup(worldComp, `${comp.label.split(' ')[0].toUpperCase()} DOWN +450`, 'info');
        this.spawnShockwave(worldComp, 0xf43f5e, 46, 0.4);
        this.radioMessage =
          comp.effect === 'shield_regen'
            ? `${comp.label} destroyed - shield regen crippled!`
            : comp.effect === 'fire_rate'
              ? `${comp.label} destroyed - weapon cadence reduced!`
              : `${comp.label} disabled!`;
        this.radioTimer = 3.4;
        this.spawnBurst(worldComp, 26, 0xf43f5e, 165, 3.4);
        this.audio.playExplosion(true);
        this.replay.recordEvent(this.elapsedMissionSec, 'hit', comp.label);
        const rig = this.enemyRigs.get(e.id);
        const cm = rig?.componentMeshes.get(comp.id);
        if (cm) cm.visible = false;
      }
    }

    const shieldBefore = e.shield;
    const res = applyDirectionalDamage(
      {
        hp: e.hp,
        shield: e.shield,
        shieldFrontBonus: e.shieldFrontBonus,
        position: e.position,
        forward: getAircraftForward(e.quaternion),
      },
      fromPos,
      split.hullDamage,
      shieldMult
    );
    e.hp = Math.max(0, e.hp - res.hpDamage);
    e.shield = Math.max(0, e.shield - res.shieldDamage);
    e.hitFlash = 0.08;
    if (shieldBefore > 0 && e.shield <= 0) {
      this.spawnPopup(hitPos, 'SHIELD DOWN', 'shield');
      this.spawnBurst(hitPos, 12, 0xe879f9, 120, 1.9);
    }

    this.spawnBurst(
      hitPos,
      res.shieldDamage > 0 ? 7 : 8,
      res.shieldDamage > 0 ? 0xe879f9 : 0xf5a524,
      res.shieldDamage > 0 ? 92 : 84,
      res.shieldDamage > 0 ? 1.65 : 1.45
    );
    if (res.shieldDamage > 0 && res.absorbedByFrontArc) {
      this.spawnBurst(hitPos, 3, 0x38e8ff, 65, 1.2);
    }
    if (fromPlayer) {
      // Gun accuracy counts cannon and ion rounds only; missile hits are tracked as missile kills
      if (!fromMissile) this.shotsHit++;
      this.hitMarkerTimer = 0.14;
      this.audio.playHit(res.shieldDamage > 0);
      if (fromMissile) {
        this.replay.recordEvent(this.elapsedMissionSec, 'hit', `MSL HIT ${e.callsign}`);
      }
    }

    if (e.hp <= 0 && e.koTimer <= 0) {
      const isBoss = e.archetype === 'boss_archon';
      e.koTimer = isBoss ? 1.1 : 0.42;
      this.kills++;
      if (fromMissile && fromPlayer) this.missileKills++;
      // Kill chain: every kill inside the 4 s window raises the score multiplier up to x3
      const chainIndex = this.killChainTimer > 0 ? this.killChain + 1 : 1;
      this.killChain = chainIndex;
      this.killChainTimer = KILL_CHAIN_WINDOW_SEC;
      const chain = computeKillChain(e.scoreValue, chainIndex);
      this.score += chain.total;
      this.killBanner =
        chain.multiplier > 1
          ? `${e.callsign} DOWN +${chain.total} · CHAIN x${Number(chain.multiplier.toFixed(1))}`
          : `${e.callsign} DOWN +${chain.total}`;
      this.killBannerTimer = 2.6;
      this.spawnPopup(e.position, `+${chain.total}`, 'score');
      this.hitstopTimer = isBoss ? 0.08 : 0.04;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + (isBoss ? 0.85 : 0.3));
      // Layered explosion: hot white/amber core + dark smoke/debris ring + expanding shockwave
      this.spawnExplosion(e.position, isBoss ? 2.6 : 1);
      this.spawnShockwave(e.position, isBoss ? 0xfbbf24 : 0xfdba74, isBoss ? 210 : 78, isBoss ? 0.65 : 0.4);
      this.audio.playExplosion(isBoss || e.archetype === 'guardian');
      this.triggerHaptic(isBoss ? [60, 40, 120] : 50);
      this.replay.recordEvent(this.elapsedMissionSec, 'kill', `${e.callsign} KO`);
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
    this.vitals.shieldRegenDelay = 4.0;
    if (triggerFeedback) {
      this.vitals.damageFlashTimer = 0.28;
      this.vitals.damageDirection = {
        x: fromPos.x - this.aircraft.position.x,
        y: fromPos.y - this.aircraft.position.y,
        z: fromPos.z - this.aircraft.position.z,
      };
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.24);
      this.triggerHaptic(40);
      this.replay.recordEvent(this.elapsedMissionSec, 'damage', 'HIT TAKEN');
    }
    if (this.vitals.hull <= 0) {
      this.vitals.alive = false;
      this.defeatDelayTimer = 0.65;
      this.audio.playExplosion(true);
    }
  }

  private evaluateObjectives(): void {
    const bossAlive = this.enemies.some((e) => e.archetype === 'boss_archon' && e.hp > 0);
    const bossSpawned = this.bossSpawned;
    const res = evaluateObjectiveGraph(
      this.objectives,
      this.passedRings.size,
      this.kills,
      this.structures,
      bossSpawned,
      bossAlive,
      this.extracted
    );
    if (res.anyPrimaryFailed && res.failReason) {
      this.finishMission(false, res.failReason);
      return;
    }
    if (res.allPrimaryComplete && !this.objectives.some((o) => o.kind === 'extract')) {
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

    const optionalCompleted = this.objectives.filter((o) => o.optional && o.completed).length;
    const bonus = computeMissionScoreBonus({
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      missileKills: this.missileKills,
      evasionScore: this.evasionScore,
      damageTaken: this.damageTaken,
      clearTimeSec: this.elapsedMissionSec,
      parTimeSec: this.activeMission.medalThresholds.parTimeSec,
      optionalCompleted,
      victory,
    });
    const finalScore = Math.round(this.score + bonus);

    const medal = computeMedal(victory, finalScore, this.activeMission.medalThresholds);
    const creditsEarned = victory
      ? Math.round(finalScore * 0.25 + (medal === 'gold' ? 280 : medal === 'silver' ? 160 : 80))
      : Math.round(finalScore * 0.08);

    const summary: DebriefSummary = {
      missionId: this.activeMission.id,
      missionCode: this.activeMission.code,
      missionTitle: this.activeMission.title,
      victory,
      score: finalScore,
      bestScore: Math.round(Math.max(finalScore, this.profile.missionRecords[this.activeMission.id].bestScore)),
      medal,
      clearTimeSec: Math.round(this.elapsedMissionSec),
      kills: this.kills,
      missileKills: this.missileKills,
      evasionScore: Math.round(this.evasionScore),
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      accuracyPct: this.shotsFired > 0 ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100)) : 0,
      damageTaken: Math.round(this.damageTaken),
      objectivesCompleted: this.objectives.filter((o) => o.completed).length,
      objectivesTotal: this.objectives.length,
      optionalCompleted,
      newUnlock: victory && this.activeMission.unlockReward ? this.activeMission.unlockReward : null,
      reason,
      replayReady: this.replay.hasData(),
    };

    this.callbacks.onGameOver(summary, creditsEarned);
  }

  private updateVisuals(dt: number, alpha: number): void {
    // Animate mission landmarks & shared atmosphere uniforms
    this.atmosphere.uniforms.uTime.value = this.simTime;
    if (this.landmarks) {
      for (let i = 0; i < this.landmarks.animatedParts.length; i++) {
        this.landmarks.animatedParts[i].rotation.z += dt * (i % 2 === 0 ? 0.25 : -0.18);
      }
    }
    if (this.world) {
      this.world.update(this.camera);
    }
    if (this.mode === 'playing') {
      const atm = this.atmosphere.currentParams();
      if (atm) {
        const targetDensity = atm.fogDensity / Math.max(0.45, this.weather.visibilityMult);
        const fog = this.atmosphere.uniforms.uFogParams.value;
        fog.x += (targetDensity - fog.x) * Math.min(1, dt * 2.5);
      }
    }
    for (const hz of this.hazards) {
      const beam = this.telegraphBeams.get(hz.id);
      if (!beam) continue;
      const mat = beam.material as THREE.MeshBasicMaterial;
      if (hz.telegraphTimer > 0) {
        const pulse = 0.55 + Math.sin(this.simTime * 34) * 0.35;
        mat.opacity = 0.22 + (1 - hz.telegraphTimer / 1.15) * 0.35 * pulse;
        beam.visible = true;
      } else {
        mat.opacity = 0;
        beam.visible = false;
      }
    }

    // If watching recorded replay, reconstruct full combat scene solely from interpolated ReplayFrame
    if (this.mode === 'replay' && this.replayFrameCache) {
      const rf = this.replayFrameCache;
      this.enemyGroup.visible = false;
      this.missileGroup.visible = false;
      this.flareGroup.visible = false;
      this.replayEnemyGroup.visible = true;
      this.replayMissileGroup.visible = true;

      this.playerRig.root.position.set(rf.playerPos.x, rf.playerPos.y, rf.playerPos.z);
      this.playerRig.root.quaternion.set(rf.playerQuat.x, rf.playerQuat.y, rf.playerQuat.z, rf.playerQuat.w);
      this.playerRig.leftAileron.rotation.x = rf.rollInput * 0.35 + rf.pitchInput * 0.28;
      this.playerRig.rightAileron.rotation.x = -rf.rollInput * 0.35 + rf.pitchInput * 0.28;
      this.playerRig.leftRudder.rotation.y = rf.yawInput * 0.3;
      this.playerRig.rightRudder.rotation.y = rf.yawInput * 0.3;
      const abScale = rf.afterburner ? 1.85 + Math.sin(this.simTime * 42) * 0.18 : 0.45 + rf.throttle * 0.65;
      this.playerRig.afterburners.forEach((f) => {
        f.scale.set(1, 1, abScale);
        (f.material as THREE.MeshBasicMaterial).color.setHex(rf.afterburner ? 0xf59e0b : 0x22d3ee);
      });

      // Reconstruct enemies (including previously killed craft & destroyed boss components)
      const activeEnemyIds = new Set<string>();
      for (const snap of rf.enemies) {
        activeEnemyIds.add(snap.id);
        let rig = this.replayEnemyRigs.get(snap.id);
        if (!rig) {
          const compIds = this.enemyComponentIds.get(snap.id) ?? [];
          rig = buildEnemyMesh(snap.archetype, this.textures, snap.isFriendly, compIds);
          this.patchAerialTree(rig.root);
          this.replayEnemyGroup.add(rig.root);
          this.replayEnemyRigs.set(snap.id, rig);
        }
        rig.root.visible = true;
        rig.root.position.set(snap.pos.x, snap.pos.y, snap.pos.z);
        rig.root.quaternion.set(snap.quat.x, snap.quat.y, snap.quat.z, snap.quat.w);
        // Replay the KO tumble from the recorded koTimer instead of ignoring it
        const koTumble = computeReplayKoTumble(snap.koTimer);
        if (koTumble.rollRad > 0) {
          rig.root.rotateZ(koTumble.rollRad);
          rig.root.rotateX(koTumble.pitchRad);
          rig.root.position.y -= koTumble.sinkMeters;
        }
        if (rig.spinner) rig.spinner.rotation.y += dt * (snap.archetype === 'boss_archon' ? 1.1 : 2.2);
        if (rig.shieldShell) {
          rig.shieldShell.visible = snap.shieldRatio > 0;
          if (snap.shieldRatio > 0) {
            (rig.shieldShell.material as THREE.MeshBasicMaterial).opacity = 0.09 + 0.14 * snap.shieldRatio;
          }
        }
        if (rig.componentMeshes.size > 0) {
          const destroyedSet = new Set(snap.destroyedComponentIds);
          rig.componentMeshes.forEach((cm, cid) => {
            cm.visible = !destroyedSet.has(cid);
          });
        }
        if (snap.archetype === 'phantom') {
          const targetOpacity = snap.cloakActive ? 0.14 : 1.0;
          rig.cloakMaterials.forEach((m) => {
            m.opacity = targetOpacity;
          });
        }
      }
      this.replayEnemyRigs.forEach((rig, id) => {
        if (!activeEnemyIds.has(id)) rig.root.visible = false;
      });

      // Reconstruct missiles using shared GPU geometries/materials
      const activeMissileIds = new Set<number>();
      for (const ms of rf.missiles) {
        activeMissileIds.add(ms.id);
        let mesh = this.replayMissileMeshes.get(ms.id);
        if (!mesh) {
          mesh = new THREE.Mesh(
            this.missileGeo,
            ms.friendly ? this.missileFriendlyMat : this.missileEnemyMat
          );
          this.replayMissileGroup.add(mesh);
          this.replayMissileMeshes.set(ms.id, mesh);
        }
        mesh.visible = true;
        mesh.position.set(ms.pos.x, ms.pos.y, ms.pos.z);
        mesh.quaternion.set(ms.quat.x, ms.quat.y, ms.quat.z, ms.quat.w);
      }
      this.replayMissileMeshes.forEach((mesh, id) => {
        if (!activeMissileIds.has(id)) mesh.visible = false;
      });

      // Reconstruct projectile tracers
      let rpCount = 0;
      for (let i = 0; i < rf.projectiles.length && rpCount < MAX_PROJECTILES; i++) {
        const p = rf.projectiles[i];
        this._vec3.set(p.pos.x, p.pos.y, p.pos.z);
        this._vec3b.set(p.vel.x, p.vel.y, p.vel.z);
        if (this._vec3b.lengthSq() < 1e-4) this._vec3b.set(0, 0, -1);
        else this._vec3b.normalize();
        this._mat4.lookAt(this._vec3, this._vec3c.copy(this._vec3).add(this._vec3b), THREE.Object3D.DEFAULT_UP);
        const sx = p.kind === 'ion' ? 2.4 : p.kind === 'boss_orb' ? 2.8 : 0.85;
        const sz = p.kind === 'ion' ? 2.6 : p.kind === 'enemy_lance' ? 2.8 : 1.25;
        this._scale.set(sx, sx, sz);
        this._mat4.scale(this._scale);
        this._mat4.setPosition(this._vec3);
        this.projInstanced.setMatrixAt(rpCount, this._mat4);
        this._color.setHex(
          p.kind === 'ion' ? 0x22d3ee : p.kind === 'cannon' ? 0xfde047 : p.kind === 'enemy_lance' ? 0xf43f5e : 0xe879f9
        );
        this.projInstanced.setColorAt(rpCount, this._color);
        rpCount++;
      }
      this.projInstanced.count = rpCount;
      this.projInstanced.instanceMatrix.needsUpdate = true;
      if (this.projInstanced.instanceColor) this.projInstanced.instanceColor.needsUpdate = true;

      // Reconstruct structures visibility (rings cleared / platforms destroyed)
      for (const stSnap of rf.structures) {
        const mesh = this.structureMeshes.get(stSnap.id);
        if (mesh) mesh.visible = !stSnap.destroyed;
      }

      this.updateCamera(dt, alpha);
      return;
    }

    // Previous-to-current simulation interpolation for smooth high-Hz rendering
    const pInterpX = this.aircraft.prevPosition.x + (this.aircraft.position.x - this.aircraft.prevPosition.x) * alpha;
    const pInterpY = this.aircraft.prevPosition.y + (this.aircraft.position.y - this.aircraft.prevPosition.y) * alpha;
    const pInterpZ = this.aircraft.prevPosition.z + (this.aircraft.position.z - this.aircraft.prevPosition.z) * alpha;
    const pInterpQ = quatSlerp(this.aircraft.prevQuaternion, this.aircraft.quaternion, alpha);

    // Player jet visual sync
    this.playerRig.root.position.set(pInterpX, pInterpY, pInterpZ);
    this.playerRig.root.quaternion.set(pInterpQ.x, pInterpQ.y, pInterpQ.z, pInterpQ.w);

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

    // Enemies visual sync (with state interpolation)
    for (const e of this.enemies) {
      const rig = this.enemyRigs.get(e.id);
      if (!rig) continue;
      rig.root.visible = true;
      const ex = e.prevPosition.x + (e.position.x - e.prevPosition.x) * alpha;
      const ey = e.prevPosition.y + (e.position.y - e.prevPosition.y) * alpha;
      const ez = e.prevPosition.z + (e.position.z - e.prevPosition.z) * alpha;
      const eq = quatSlerp(e.prevQuaternion, e.quaternion, alpha);
      rig.root.position.set(ex, ey, ez);
      rig.root.quaternion.set(eq.x, eq.y, eq.z, eq.w);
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
      if (this.visualRng() < 0.45) {
        this.spawnBurst(f.position, 1, 0xfef3c7, 22, 0.95);
      }
    }

    // Engine exhaust glow (feeds the bloom pass when the afterburner lights)
    if (this.mode === 'playing' && this.vitals.alive) {
      const ab = this.aircraft.afterburner;
      for (const side of [-0.84, 0.84]) {
        this._vec3.set(side, 0, 6.9).applyQuaternion(this.playerRig.root.quaternion).add(this.playerRig.root.position);
        this.spawnBurst(this._vec3, 1, ab ? 0xffa040 : 0x6fd8ff, 2, ab ? 2.6 : 1.3, 'glow', 0, 0.07, ab ? 1 : 0.55);
      }
    }

    // Sprite particle update: write glow and smoke batches
    let glowCount = 0;
    let smokeCount = 0;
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
      if (pt.kind === 'smoke') {
        // Smoke drags to a stop, billows outward and fades
        pt.vel.multiplyScalar(Math.exp(-1.6 * dt));
        this._scale.setScalar(pt.scale * (1 + pt.grow * pt.life));
        this._mat4.compose(pt.pos, this._quat, this._scale);
        this.particleMeshes.smoke.setMatrixAt(smokeCount, this._mat4);
        this.particleMeshes.smoke.setColorAt(smokeCount, pt.color);
        this.particleMeshes.smoke.geometry.attributes.aAlpha.setX(smokeCount, pt.alpha * Math.pow(t, 1.3));
        smokeCount++;
      } else {
        this._scale.setScalar(pt.scale * (0.35 + 0.65 * t));
        this._mat4.compose(pt.pos, this._quat, this._scale);
        this.particleMeshes.glow.setMatrixAt(glowCount, this._mat4);
        this.particleMeshes.glow.setColorAt(glowCount, pt.color);
        this.particleMeshes.glow.geometry.attributes.aAlpha.setX(glowCount, pt.alpha * Math.pow(t, 1.5));
        glowCount++;
      }
    }
    for (const [mesh, count] of [
      [this.particleMeshes.glow, glowCount],
      [this.particleMeshes.smoke, smokeCount],
    ] as Array<[THREE.InstancedMesh, number]>) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.geometry.attributes.aAlpha.needsUpdate = true;
    }

    // Wingtip vapour trails under high G
    if (this.mode === 'playing' && this.aircraft.gLoad > 5.5 && this.vitals.alive) {
      const right = getAircraftRight(this.aircraft.quaternion);
      const p = this.aircraft.position;
      for (const side of [-6.5, 6.5]) {
        this.spawnBurst(
          { x: p.x + right.x * side, y: p.y + right.y * side, z: p.z + right.z * side },
          1,
          0xf1f5f9,
          2,
          0.75,
          'smoke',
          1.6,
          0.8,
          0.4
        );
      }
    }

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

    // Expanding shockwave rings on kills, component breaks and boss phase shifts
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const t = 1 - Math.max(0, sw.life) / sw.maxLife;
      sw.mesh.scale.setScalar(2 + sw.maxRadius * (1 - (1 - t) * (1 - t)));
      sw.mesh.quaternion.copy(this.camera.quaternion);
      sw.material.opacity = (1 - t) * (1 - t) * 0.85;
      if (sw.life <= 0) {
        this.shockwaveGroup.remove(sw.mesh);
        sw.material.dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    // Camera choreography
    this.updateCamera(dt, alpha);

    // Keep the sun shadow frustum centred on the player jet
    if (this.renderer.shadowMap.enabled) {
      const sunDir = this.atmosphere.uniforms.uSunDir.value;
      this.sunLight.position.copy(this.playerRig.root.position).addScaledVector(sunDir, 360);
      this.sunLight.target.position.copy(this.playerRig.root.position);
      this.sunLight.target.updateMatrixWorld();
    }

    // Live cockpit MFD updates (~7 Hz) when sitting in cockpit
    if (
      this.mode === 'playing' &&
      this.profile.settings.cameraMode === 'cockpit' &&
      this.simTime - this.lastMfdUpdate >= 0.14
    ) {
      this.lastMfdUpdate = this.simTime;
      updateLiveMfds(this.textures, this.lastHudSnapshot);
    }
  }

  private updateCamera(dt: number, alpha = 1): void {
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.45);
    const shakeAmt = this.profile.settings.reducedMotion ? 0 : this.shakeTrauma * this.shakeTrauma;

    if (this.mode === 'replay' && this.replayFrameCache) {
      const rf = this.replayFrameCache;
      const rPos = this._vec3.set(rf.playerPos.x, rf.playerPos.y, rf.playerPos.z);
      const rQuat = this._quat.set(rf.playerQuat.x, rf.playerQuat.y, rf.playerQuat.z, rf.playerQuat.w);
      const fwdR = getAircraftForward(rf.playerQuat);
      const upR = getAircraftUp(rf.playerQuat);
      const isCockpitR = this.replay.camera === 'cockpit';
      this.cockpitRig.root.visible = isCockpitR;
      this.playerRig.root.visible = !isCockpitR;

      if (isCockpitR) {
        this.camera.position.set(rPos.x + upR.x * 1.2 + fwdR.x * 1.8, rPos.y + upR.y * 1.2 + fwdR.y * 1.8, rPos.z + upR.z * 1.2 + fwdR.z * 1.8);
        this.camera.quaternion.copy(rQuat);
      } else if (this.replay.camera === 'chase') {
        const target = this._vec3b.set(rPos.x - fwdR.x * 24 + upR.x * 7, rPos.y - fwdR.y * 24 + upR.y * 7, rPos.z - fwdR.z * 24 + upR.z * 7);
        this.camPosCurrent.lerp(target, 1 - Math.exp(-8 * dt));
        this.camQuatCurrent.slerp(rQuat, 1 - Math.exp(-8 * dt));
        this.camera.position.copy(this.camPosCurrent);
        this.camera.quaternion.copy(this.camQuatCurrent);
      } else {
        this.replayAngle += dt * 0.42;
        const target = this._vec3b.set(rPos.x + Math.sin(this.replayAngle) * 34, rPos.y + 10, rPos.z + Math.cos(this.replayAngle) * 34);
        this.camPosCurrent.lerp(target, 1 - Math.exp(-6 * dt));
        this.camera.position.copy(this.camPosCurrent);
        this.camera.lookAt(rPos);
      }
      this.camera.fov = rf.afterburner ? 80 : 66;
      this.camera.updateProjectionMatrix();
      return;
    }

    const interpQ = quatSlerp(this.aircraft.prevQuaternion, this.aircraft.quaternion, alpha);
    const jetPos = this._vec3.set(
      this.aircraft.prevPosition.x + (this.aircraft.position.x - this.aircraft.prevPosition.x) * alpha,
      this.aircraft.prevPosition.y + (this.aircraft.position.y - this.aircraft.prevPosition.y) * alpha,
      this.aircraft.prevPosition.z + (this.aircraft.position.z - this.aircraft.prevPosition.z) * alpha
    );
    const jetQuat = this._quat.set(interpQ.x, interpQ.y, interpQ.z, interpQ.w);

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

    const fwd = getAircraftForward(interpQ);
    const up = getAircraftUp(interpQ);
    const right = getAircraftRight(interpQ);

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
        jetPos.x - fwd.x * 17 + up.x * 4.6,
        jetPos.y - fwd.y * 17 + up.y * 4.6,
        jetPos.z - fwd.z * 17 + up.z * 4.6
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
      // Orbit camera (formerly replay camera)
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
      this.camera.position.x += (this.visualRng() - 0.5) * shakeAmt * 2.1;
      this.camera.position.y += (this.visualRng() - 0.5) * shakeAmt * 2.1;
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

    // Maps any world position to a HUD marker: on-screen coordinates when visible, or an
    // edge-of-frame anchor plus outward arrow angle for contacts outside the view.
    const placeOnScreen = (
      pos: Vec3,
      proj: { x: number; y: number; inFront: boolean }
    ): { x: number; y: number; offscreen: boolean; edgeAngleDeg: number } => {
      const camDir = proj.inFront
        ? null
        : inverseRotateVecByQuat(
            {
              x: pos.x - this.camera.position.x,
              y: pos.y - this.camera.position.y,
              z: pos.z - this.camera.position.z,
            },
            this.camera.quaternion
          );
      return computeScreenAnchor(proj, camDir);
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
      const placed = placeOnScreen(e.position, proj);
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
        x: placed.x,
        y: placed.y,
        offscreen: placed.offscreen,
        edgeAngleDeg: placed.edgeAngleDeg,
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
        maneuver: e.maneuver,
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
      const placed = placeOnScreen(st.position, proj);
      projections.push({
        id: st.id,
        label: st.kind === 'relay_ring' ? 'RING' : st.kind === 'extraction_gate' ? 'EXTRACT' : st.name,
        x: placed.x,
        y: placed.y,
        offscreen: placed.offscreen,
        edgeAngleDeg: placed.edgeAngleDeg,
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
        tutorialHint = 'Lock acquired - launch Missile [E]';
      } else if (incomingMissileWarning) {
        tutorialHint = 'Incoming missile - deploy Flares [F]';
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
      sideslipDeg: Math.round(this.aircraft.sideslipDeg),
      verticalSpeedMps: Math.round(this.aircraft.verticalSpeedMps),
      energyM: Math.round(this.aircraft.energy),
      dynamicPressureKpa: Number(this.aircraft.dynamicPressureKpa.toFixed(1)),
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
            maneuver: selected.maneuver,
            trackQuality: Number(selected.trackQuality.toFixed(2)),
            telegraphing: selected.telegraphActive,
            bossPhase: selected.archetype === 'boss_archon' ? selected.bossPhase : undefined,
            components:
              selected.components.length > 0
                ? selected.components.map((c) => ({
                    id: c.id,
                    label: c.label,
                    hpPct: Math.round((c.hp / Math.max(1, c.maxHp)) * 100),
                    destroyed: c.destroyed,
                    effect: c.effect,
                  }))
                : undefined,
          }
        : null,
      incomingMissileWarning,
      incomingMissileDistance: Math.round(incomingMissileDistance),
      rwrThreats: buildRwrThreats(
        this.aircraft.position,
        this.aircraft.quaternion,
        this.missiles,
        this.enemies
          .filter((e) => !e.isFriendly && e.koTimer <= 0 && e.telegraphActive)
          .map((e) => ({
            id: e.id,
            position: e.position,
            kind: e.archetype === 'lance' ? 'lance' : 'lock',
            severity: e.archetype === 'boss_archon' ? 0.95 : 0.72,
          }))
      ),
      threatTelegraph: this.enemies.some((e) => !e.isFriendly && e.telegraphActive),
      inStormHazard: this.inStormHazard,
      ionInterference: Number(this.weather.ionInterference.toFixed(2)),
      turbulenceIntensity: Number(this.weather.turbulenceIntensity.toFixed(2)),
      inCloud: this.weather.inCloud,
      lightningWarning: this.weather.lightningWarning,
      hitMarkerTimer: this.hitMarkerTimer,
      killBanner: this.killBanner,
      radioMessage: this.radioMessage,
      damageFlash: clamp(this.vitals.damageFlashTimer / 0.28, 0, 1),
      score: Math.round(this.score),
      kills: this.kills,
      killChain: this.killChain,
      killChainTimer: Number(this.killChainTimer.toFixed(2)),
      popups: this.popups.map((p) => ({ ...p })),
      elapsedSec: Math.round(this.elapsedMissionSec),
      waveIndex: this.director.firedWaves.size,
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
      hasWingman: this.enemies.some((e) => e.isFriendly && e.hp > 0 && e.koTimer <= 0),
      wingmanCommand: this.wingmanCommand,
      replayAvailable: this.replay.hasData(),
      perf: this.getPerformance(),
    };

    this.lastHudSnapshot = snapshot;
    this.callbacks.onHudUpdate(snapshot);
  }

  public setWingmanCommand(cmd: WingmanCommand): void {
    this.wingmanCommand = cmd;
    const labelMap: Record<WingmanCommand, string> = {
      attack_target: 'Wingman: Engaging your target.',
      cover_me: 'Wingman: Covering your six.',
      engage_nearest: 'Wingman: Weapons free.',
      regroup: 'Wingman: Rejoining formation.',
      defend_objective: 'Wingman: Defending objective.',
    };
    this.radioMessage = labelMap[cmd];
    this.radioTimer = 2.6;
  }

  public startReplay(): boolean {
    if (!this.replay.startPlayback()) return false;
    this.clearReplayMeshes();
    this.mode = 'replay';
    this.enemyGroup.visible = false;
    this.missileGroup.visible = false;
    this.flareGroup.visible = false;
    this.replayEnemyGroup.visible = true;
    this.replayMissileGroup.visible = true;
    this.replayFrameCache = this.replay.stepPlayback(0);
    this.replayUiTimer = 0;
    this.callbacks.onReplayState?.(this.replay.getUiState());
    return true;
  }

  public stopReplay(returnTo: GameModeState = 'gameover'): void {
    this.replay.stopPlayback();
    this.replayFrameCache = null;
    this.clearReplayMeshes();
    this.enemyGroup.visible = true;
    this.missileGroup.visible = true;
    this.flareGroup.visible = true;
    this.replayEnemyGroup.visible = false;
    this.replayMissileGroup.visible = false;
    for (const st of this.structures) {
      const mesh = this.structureMeshes.get(st.id);
      if (!mesh) continue;
      mesh.visible =
        st.kind === 'relay_ring'
          ? !this.passedRings.has(st.id)
          : st.kind === 'extraction_gate'
            ? true
            : !st.destroyed;
    }
    this.mode = returnTo;
    this.callbacks.onReplayState?.(this.replay.getUiState());
  }

  public toggleReplayPlay(): void {
    this.replay.playing = !this.replay.playing;
    this.callbacks.onReplayState?.(this.replay.getUiState());
  }

  public scrubReplay(ratio: number): void {
    this.replay.setScrubNormalized(ratio);
    this.replayFrameCache = this.replay.sampleInterpolated(this.replay.playheadSec);
    this.callbacks.onReplayState?.(this.replay.getUiState());
  }

  public jumpReplayTime(timeSec: number): void {
    this.replay.jumpToTime(this.replay.getStartTime() + timeSec);
    this.replayFrameCache = this.replay.sampleInterpolated(this.replay.playheadSec);
    this.callbacks.onReplayState?.(this.replay.getUiState());
  }

  public setReplaySpeed(speed: number): void {
    this.replay.speed = clamp(speed, 0.25, 2.0);
    this.callbacks.onReplayState?.(this.replay.getUiState());
  }

  public setReplayCamera(cam: ReplayCameraMode): void {
    this.replay.camera = cam;
    this.callbacks.onReplayState?.(this.replay.getUiState());
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera) return;
    this.width = Math.max(320, this.container.clientWidth || window.innerWidth);
    this.height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
    this.baseRatio = this.computeBaseRatio(this.profile.settings.quality);
    this.scaler.reset();
    this.applyRenderScale();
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
      const frameMs = Math.min(500, Math.max(1, now - this.lastTimeMs));
      const rawDt = clamp(frameMs / 1000, 0.001, 0.05);
      this.lastTimeMs = now;
      if (document.visibilityState === 'visible' && this.scaler.update(frameMs)) {
        this.applyRenderScale();
      }

      if (this.mode === 'replay') {
        this.replayFrameCache = this.replay.stepPlayback(rawDt);
        this.replayUiTimer += rawDt;
        if (this.replayUiTimer >= 0.1) {
          this.replayUiTimer = 0;
          this.callbacks.onReplayState?.(this.replay.getUiState());
        }
      } else if (this.hitstopTimer > 0) {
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

      const interpAlpha = this.mode === 'playing' ? clamp(this.accumulator / FIXED_DT, 0, 1) : 1;
      this.updateVisuals(rawDt, interpAlpha);
      if (this.postFx) this.postFx.render();
      else this.renderer.render(this.scene, this.camera);

      this.hudEmitTimer += rawDt;
      if (this.mode === 'playing' && this.hudEmitTimer >= HUD_EMIT_INTERVAL) {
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
    this.clearDynamicMeshes();
    this.missileGeo.dispose();
    this.missileFriendlyMat.dispose();
    this.missileEnemyMat.dispose();
    this.flareGeo.dispose();
    this.flareMat.dispose();
    this.clearShockwaves();
    this.shockwaveGeo.dispose();
    this.input.detach();
    this.audio.dispose();
    this.textures?.dispose();
    this.world?.dispose();
    this.landmarks?.dispose();
    this.particleMeshes?.dispose();
    this.atmosphere?.dispose();
    this.postFx?.dispose();
    this.scene.environment?.dispose();
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}

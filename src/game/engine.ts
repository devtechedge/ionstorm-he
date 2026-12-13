import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { assignAttackTokens, createEnemyEntity, ENEMY_SPECS, stepEnemyAI } from './ai';
import { SoundEngine } from './audio';
import {
  applyDirectionalDamage,
  checkOrientedGateCrossing,
  getComponentWorldPosition,
  segmentPointDistanceSq,
  testSweptComponentHit,
} from './collision';
import { buildMissionEnvironment, MOOD_PALETTES, type BuiltEnvironment } from './environment';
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
import { FlightInputHub } from './input';
import {
  computeMissionScoreBonus,
  createDirectorState,
  evaluateMissionWaves,
  evaluateObjectiveGraph,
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
import { computeEffectiveStats, computeMedal } from './profile';
import { ReplayRecorder, type ReplayFrame } from './replay';
import { createSeededRng } from './rng';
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
  computeLeadPoint,
  createInitialWeaponState,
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

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onReplayState?: (state: ReplayUiState) => void;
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
  private envBuilt: BuiltEnvironment | null = null;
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
  private particleInstanced!: THREE.InstancedMesh;

  private missileGeo = new THREE.CylinderGeometry(0.45, 0.55, 5.2, 6).rotateX(Math.PI / 2);
  private missileFriendlyMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  private missileEnemyMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });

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
            vec3 col = mix(uHorizon, uMid, smoothstep(-0.04, 0.24, h));
            col = mix(col, uZenith, smoothstep(0.2, 0.84, h));
            // Subtle warm atmospheric haze band right along the horizon seam
            float band = exp(-pow((h - 0.015) * 9.0, 2.0));
            col = mix(col, mix(uHorizon, uSunColor, 0.28), band * 0.42);
            // Mie forward scatter halo + crisp solar disk
            float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
            col += uSunColor * (pow(sunDot, 8.0) * 0.22 + pow(sunDot, 36.0) * 0.38 + pow(sunDot, 220.0) * 1.65);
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

      // Mission-specific environment is built inside loadMissionWorld via buildMissionEnvironment(mission)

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
      this.replayEnemyGroup.visible = false;
      this.replayMissileGroup.visible = false;
      this.scene.add(this.replayEnemyGroup);
      this.scene.add(this.replayMissileGroup);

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
    this.updateVisuals(0.016, 1);
    this.emitHud();
  }

  public previewMission(missionId: MissionId): void {
    const mission = getMissionById(missionId);
    this.activeMission = mission;
    this.loadMissionWorld(mission, true);
  }

  private clearReplayMeshes(): void {
    this.replayEnemyRigs.forEach((rig) => this.replayEnemyGroup.remove(rig.root));
    this.replayEnemyRigs.clear();
    this.replayMissileMeshes.forEach((m) => this.replayMissileGroup.remove(m));
    this.replayMissileMeshes.clear();
  }

  private clearDynamicMeshes(): void {
    if (this.envBuilt) {
      this.scene.remove(this.envBuilt.group);
      this.envBuilt.dispose();
      this.envBuilt = null;
    }
    this.clearReplayMeshes();
    this.enemyRigs.forEach((rig) => this.enemyGroup.remove(rig.root));
    this.enemyRigs.clear();
    this.enemyComponentIds.clear();
    this.structureMeshes.forEach((m) => this.structureGroup.remove(m));
    this.structureMeshes.clear();
    this.hazardMeshes.forEach((m) => this.structureGroup.remove(m));
    this.hazardMeshes.clear();
    this.telegraphBeams.forEach((b) => this.structureGroup.remove(b));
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
    this.applyMood(mission.environmentMood);
    this.envBuilt = buildMissionEnvironment(mission);
    this.scene.add(this.envBuilt.group);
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
      const m = buildStructureMesh(st, this.textures);
      m.visible = st.active || st.kind === 'extraction_gate';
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
    slot.damage = friendly ? WEAPON_SPECS.missile.damage : 24;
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
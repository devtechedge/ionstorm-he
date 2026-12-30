export type GameModeState = 'title' | 'playing' | 'paused' | 'gameover' | 'replay';

export type CameraMode = 'cockpit' | 'chase' | 'wing' | 'tactical' | 'orbit';

export type ReplayCameraMode = 'cockpit' | 'chase' | 'orbit';

export type QualityPreset = 'high' | 'balanced' | 'performance';

export type Difficulty = 'pilot' | 'ace' | 'apex';

export type EnemyArchetype =
  | 'scout'
  | 'interceptor'
  | 'lance'
  | 'shielded'
  | 'phantom'
  | 'guardian'
  | 'boss_archon';

export type AIState =
  | 'patrol'
  | 'detect'
  | 'approach'
  | 'attack'
  | 'evade'
  | 'regroup'
  | 'retreat'
  | 'support';

export type AIManeuver =
  | 'cruise'
  | 'lead_pursuit'
  | 'pure_pursuit'
  | 'lag_pursuit'
  | 'high_yo_yo'
  | 'low_yo_yo'
  | 'break_turn'
  | 'scissors'
  | 'bracket'
  | 'disengage'
  | 'reengage'
  | 'missile_evade'
  | 'formation';

export type WingmanCommand =
  | 'attack_target'
  | 'cover_me'
  | 'engage_nearest'
  | 'regroup'
  | 'defend_objective';

export type MissionId = 'redline' | 'cloudbreak' | 'ion_divide' | 'black_zenith' | 'gauntlet';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface WeatherSample {
  airDensityMult: number;
  wind: Vec3;
  turbulence: Vec3;
  turbulenceIntensity: number; // 0..1
  visibilityMult: number; // 0.35..1
  ionInterference: number; // 0..1
  inCloud: boolean;
  lightningWarning: boolean;
}

export interface InputFrame {
  /** -1 = left bank/roll, +1 = right bank/roll */
  roll: number;
  /** -1 = pitch down/dive, +1 = pitch up/climb */
  pitch: number;
  /** -1 = yaw left, +1 = yaw right */
  yaw: number;
  /** 0..1.2 (1.0..1.2 is afterburner detent) */
  throttle: number;
  afterburner: boolean;
  fireCannon: boolean;
  fireMissile: boolean;
  fireIon: boolean;
  deployFlare: boolean;
  shieldBurst: boolean;
  cycleTarget: boolean;
  brake: boolean;
  wingmanCommand: WingmanCommand | null;
}

export interface FlightAssists {
  coordinatedTurn: boolean;
  autoLevel: boolean;
  aimAssist: boolean;
  rudderTrim: number;
  stallProtect: boolean;
}

export interface FlightParams {
  mass: number;
  maxThrust: number;
  afterburnerMultiplier: number;
  wingArea: number;
  baseDragCoeff: number; // CD0
  inducedDragFactor: number; // k in CD0 + k*CL^2
  liftSlope: number; // dCL/dAlpha per rad
  zeroLiftAoARad: number;
  maxCL: number;
  stallAoADeg: number;
  overspeedDragStart: number;
  maxSpeed: number;
  overspeedThreshold: number;
  stallSpeed: number;
  cruiseSpeed: number;
  minAltitude: number;
  maxAltitude: number;
  pitchRate: number;
  rollRate: number;
  yawRate: number;
  angularDamping: number;
  pitchInertia: number;
  rollInertia: number;
  yawInertia: number;
  maxG: number;
  minG: number;
  arenaRadius: number;
}

export interface AircraftState {
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  quaternion: Quat;
  prevQuaternion: Quat;
  angularVelocity: Vec3; // local pitch (x), yaw (y), roll (z)
  airspeed: number;
  altitude: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttle: number;
  afterburner: boolean;
  aoaDeg: number;
  sideslipDeg: number;
  gLoad: number;
  dynamicPressureKpa: number;
  airDensityKgM3: number;
  liftForceN: number;
  dragForceN: number;
  energy: number; // specific energy E = h + v^2/(2g) (m)
  verticalSpeedMps: number;
  stalling: boolean;
  overspeed: boolean;
  fuel: number; // 0..100 for afterburner reserve
  controlSurfacePitch: number;
  controlSurfaceRoll: number;
  controlSurfaceYaw: number;
}

export interface WeaponState {
  cannonHeat: number; // 0..1
  cannonOverheated: boolean;
  cannonCooldown: number;
  missileCount: number;
  maxMissiles: number;
  missileReloadTimer: number;
  missileCooldown: number;
  ionCharge: number; // 0..1
  ionCooldown: number;
  flareCount: number;
  maxFlares: number;
  flareCooldown: number;
  flareReloadTimer: number;
  shieldBurstCooldown: number;
  shieldBurstActiveTimer: number;
  lockTargetId: string | null;
  lockProgress: number; // 0..1
  lockStatus: 'none' | 'acquiring' | 'locked' | 'lost';
}

export interface VitalState {
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  shieldRegenDelay: number;
  hitFlashTimer: number;
  damageDirection: Vec3 | null;
  damageFlashTimer: number;
  alive: boolean;
}

export interface EnemyComponent {
  id: string;
  label: string;
  offset: Vec3;
  hitboxRadius: number;
  halfExtents?: Vec3; // quaternion-rotated OBB half-sizes for faithful component silhouettes
  effect: 'shield_regen' | 'fire_rate' | 'defense_turret';
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface EnemyEntity {
  id: string;
  callsign: string;
  archetype: EnemyArchetype;
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  quaternion: Quat;
  prevQuaternion: Quat;
  angularVelocity: Vec3;
  speed: number;
  aoaDeg: number;
  sideslipDeg: number;
  gLoad: number;
  energy: number;
  stalling: boolean;
  closureRate: number; // + = closing toward target (m/s)
  aspectAngleDeg: number; // 0 = tail aspect, 180 = head-on
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  shieldFrontBonus: number;
  aiState: AIState;
  maneuver: AIManeuver;
  stateTimer: number;
  maneuverTimer: number;
  attackTimer: number;
  telegraphTimer: number;
  telegraphActive: boolean;
  fireCooldown: number;
  missileCooldown: number;
  flareCount: number;
  flareCooldown: number;
  cloakActive: boolean;
  cloakTimer: number;
  cloakCooldown: number;
  hasAttackToken: boolean;
  targetId: string;
  orbitDir: number;
  orbitAngle: number;
  preferredRange: number;
  turnRate: number;
  maxSpeed: number;
  minSpeed: number;
  radarRange: number;
  trackQuality: number; // 0..1
  lastKnownTargetPos: Vec3 | null;
  memoryTimer: number;
  rwrThreatDir: Vec3 | null;
  radius: number;
  scoreValue: number;
  hitFlash: number;
  koTimer: number; // > 0 when dying before removal
  bossPhase: 1 | 2 | 3;
  components: EnemyComponent[];
  isFriendly?: boolean;
  isObjectiveTarget?: boolean;
}

export interface StructureEntity {
  id: string;
  name: string;
  kind: 'platform' | 'harvester' | 'lift_tower' | 'relay_ring' | 'extraction_gate';
  position: Vec3;
  normal: Vec3; // unit normal for directional plane crossing (rings & extraction)
  radius: number;
  hp: number;
  maxHp: number;
  friendly: boolean;
  destroyed: boolean;
  active: boolean;
}

export interface ProjectileEntity {
  active: boolean;
  id: number;
  kind: 'cannon' | 'ion' | 'enemy_bolt' | 'enemy_lance' | 'boss_orb';
  ownerId: string;
  friendly: boolean;
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  damage: number;
  shieldMultiplier: number;
  life: number;
  maxLife: number;
  radius: number;
}

export interface MissileEntity {
  active: boolean;
  id: number;
  ownerId: string;
  friendly: boolean;
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  quaternion: Quat;
  prevQuaternion: Quat;
  speed: number;
  maxSpeed: number;
  boostTime: number;
  turnRate: number; // rad/s
  navConstant: number; // proportional navigation gain
  targetId: string | null;
  prevLosDir: Vec3 | null;
  spoofedByFlareId: number | null;
  checkedFlareIds: number[];
  damage: number;
  life: number;
  maxLife: number;
  seekerRange: number;
  seekerFovCos: number;
  proximityRadius: number;
  trailTimer: number;
  missed: boolean;
}

export interface FlareEntity {
  active: boolean;
  id: number;
  friendly: boolean;
  position: Vec3;
  velocity: Vec3;
  life: number;
  maxLife: number;
  heatSignature: number;
}

export interface HazardZone {
  id: string;
  kind: 'lightning_cell' | 'ion_cloud' | 'storm_wall';
  position: Vec3;
  radius: number;
  height: number;
  pulseTimer: number;
  telegraphTimer: number; // > 0 when charging before lightning discharge
  activeFlash: number;
  damagePerSec: number;
}

export interface WaveDef {
  id: string;
  trigger: 'start' | 'time' | 'kills' | 'objective';
  triggerValue: number;
  triggerObjectiveId?: string;
  delaySec?: number;
  announcement: string;
  enemies: Array<{
    archetype: EnemyArchetype;
    count: number;
    spreadRadius: number;
    altitudeOffset: number;
    distanceAhead: number;
    callsignPrefix: string;
    isFriendly?: boolean;
    isObjectiveTarget?: boolean;
  }>;
}

export interface ObjectiveDef {
  id: string;
  title: string;
  description: string;
  kind: 'pass_gates' | 'destroy_count' | 'defend_structure' | 'destroy_structure' | 'defeat_boss' | 'extract';
  targetValue: number;
  dependsOn?: string[];
  optional?: boolean;
}

export interface MissionDef {
  id: MissionId;
  code: string;
  title: string;
  sector: string;
  durationLabel: string;
  briefing: string;
  threatLevel: 'Low' | 'Moderate' | 'High' | 'Severe';
  environmentMood: 'amber_dawn' | 'cobalt_squall' | 'ion_dusk' | 'black_zenith';
  seed: number;
  startingAltitude: number;
  startingSpeed: number;
  objectives: ObjectiveDef[];
  waves: WaveDef[];
  hazards: Omit<HazardZone, 'pulseTimer' | 'telegraphTimer' | 'activeFlash'>[];
  structures: Array<Omit<StructureEntity, 'destroyed' | 'active' | 'normal'> & { normal?: Vec3 }>;
  medalThresholds: {
    silverScore: number;
    goldScore: number;
    parTimeSec: number;
  };
  unlockReward?: string;
}

export interface MissionRuntimeObjective extends ObjectiveDef {
  progress: number;
  completed: boolean;
  failed: boolean;
  unlocked: boolean;
}

export interface HudProjection {
  id: string;
  label: string;
  x: number; // 0..1 screen normalized (clamped to the frame edge when off-screen)
  y: number; // 0..1 screen normalized (clamped to the frame edge when off-screen)
  leadX?: number;
  leadY?: number;
  leadVisible?: boolean;
  inFront: boolean;
  /** True when the contact is outside the visible frame, in front of or behind the camera. */
  offscreen?: boolean;
  /** Screen-plane angle in degrees (0 = right, 90 = down) for the off-screen edge arrow. */
  edgeAngleDeg?: number;
  distance: number;
  hpRatio: number;
  shieldRatio: number;
  locked: boolean;
  locking: boolean;
  isSelected: boolean;
  friendly: boolean;
  isObjective: boolean;
  archetype: string;
  maneuver?: AIManeuver;
}

export interface RadarContact {
  id: string;
  dx: number; // -1..1 relative to heading
  dz: number; // -1..1 relative to heading (negative = ahead)
  dy: number; // relative altitude sign
  friendly: boolean;
  selected: boolean;
  missile: boolean;
  objective: boolean;
  boss: boolean;
}

export interface RwrThreat {
  id: string;
  angleDeg: number; // 0 = ahead, 90 = right, 180 = astern, 270 = left
  kind: 'lock' | 'missile' | 'lance';
  severity: number; // 0..1
}

export interface ReplayEvent {
  timeSec: number;
  kind: 'missile_launch' | 'hit' | 'kill' | 'damage' | 'boss_phase' | 'gate_clear';
  label: string;
}

export interface ReplayUiState {
  active: boolean;
  playing: boolean;
  timeSec: number;
  durationSec: number;
  speed: number;
  camera: ReplayCameraMode;
  events: ReplayEvent[];
}

export interface HudPerfSnapshot {
  fps: number;
  frameMs: number;
  scale: number;
  baseRatio: number;
  effectiveRatio: number;
  tier: 'software' | 'low' | 'mid' | 'high';
  renderer: string;
  autoScale: boolean;
}

export interface HudSnapshot {
  speedKts: number;
  mach: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttlePct: number;
  afterburner: boolean;
  gLoad: number;
  aoaDeg: number;
  sideslipDeg: number;
  verticalSpeedMps: number;
  energyM: number;
  dynamicPressureKpa: number;
  stalling: boolean;
  overspeed: boolean;
  fuelPct: number;
  hullPct: number;
  shieldPct: number;
  cannonHeatPct: number;
  cannonOverheated: boolean;
  missiles: number;
  maxMissiles: number;
  missileReloadPct: number;
  ionChargePct: number;
  flares: number;
  maxFlares: number;
  shieldBurstCooldown: number;
  shieldBurstActive: boolean;
  lockStatus: 'none' | 'acquiring' | 'locked' | 'lost';
  lockProgress: number;
  selectedTarget: {
    id: string;
    callsign: string;
    archetype: string;
    distance: number;
    hpPct: number;
    shieldPct: number;
    aiState: string;
    maneuver: string;
    trackQuality: number;
    telegraphing: boolean;
    bossPhase?: number;
    components?: Array<{ id: string; label: string; hpPct: number; destroyed: boolean; effect: string }>;
  } | null;
  incomingMissileWarning: boolean;
  incomingMissileDistance: number;
  rwrThreats: RwrThreat[];
  threatTelegraph: boolean;
  inStormHazard: boolean;
  ionInterference: number;
  turbulenceIntensity: number;
  inCloud: boolean;
  lightningWarning: boolean;
  hitMarkerTimer: number;
  killBanner: string | null;
  radioMessage: string | null;
  damageFlash: number;
  score: number;
  kills: number;
  /** Consecutive kills inside the chain window; 1 = no chain bonus yet. */
  killChain: number;
  killChainTimer: number;
  /** Floating combat text anchored in screen space (decays on the simulation clock). */
  popups: Array<{
    id: number;
    text: string;
    x: number;
    y: number;
    ttl: number;
    maxTtl: number;
    tone: 'score' | 'shield' | 'info';
  }>;
  elapsedSec: number;
  waveIndex: number;
  totalWaves: number;
  objectives: MissionRuntimeObjective[];
  missionId: MissionId;
  missionTitle: string;
  cameraMode: CameraMode;
  projections: HudProjection[];
  radarContacts: RadarContact[];
  structureAlert: { name: string; hpPct: number } | null;
  tutorialHint: string | null;
  hasWingman: boolean;
  wingmanCommand: WingmanCommand;
  replayAvailable: boolean;
  perf: HudPerfSnapshot;
}

export interface DebriefSummary {
  missionId: MissionId;
  missionCode: string;
  missionTitle: string;
  victory: boolean;
  score: number;
  bestScore: number;
  medal: 'none' | 'bronze' | 'silver' | 'gold';
  clearTimeSec: number;
  kills: number;
  missileKills: number;
  evasionScore: number;
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  damageTaken: number;
  objectivesCompleted: number;
  objectivesTotal: number;
  optionalCompleted: number;
  newUnlock: string | null;
  reason: string;
  replayReady: boolean;
}

export type UpgradeSlotId = 'engines' | 'airframe' | 'ordnance' | 'avionics';

export interface UpgradeDef {
  id: string;
  slot: UpgradeSlotId;
  name: string;
  summary: string;
  tradeoff: string;
  cost: number;
  modifiers: {
    maxSpeedPct?: number;
    turnRatePct?: number;
    hullPct?: number;
    shieldPct?: number;
    maxMissilesDelta?: number;
    lockSpeedPct?: number;
    ionDamagePct?: number;
    cannonHeatCapPct?: number;
    flareCountDelta?: number;
  };
}

export interface ControlSettings {
  sensitivity: number; // 0.5..1.8
  deadZone: number; // 0.02..0.25
  buttonScale: number; // 0.8..1.35
  controlOpacity: number; // 0.45..1.0
  handedness: 'right' | 'left';
  invertPitch: boolean;
  /** Pointer position relative to the screen centre steers the jet (virtual stick). */
  mouseSteer: boolean;
  coordinatedTurn: boolean;
  autoLevel: boolean;
  aimAssist: boolean;
  stallProtect: boolean;
  rudderTrim: number;
  gyroEnabled: boolean;
  gyroSensitivity: number;
  hapticsEnabled: boolean;
  showTouchControls: 'auto' | 'always' | 'off';
  audioVolume: number; // 0..1
  muted: boolean;
  musicEnabled: boolean;
  quality: QualityPreset;
  dynamicResolution: boolean;
  showFps: boolean;
  reducedMotion: boolean;
  difficulty: Difficulty;
  cameraMode: CameraMode;
}

export interface MissionRecord {
  completed: boolean;
  bestScore: number;
  bestTimeSec: number | null;
  medal: 'none' | 'bronze' | 'silver' | 'gold';
  attempts: number;
}

export interface PilotProfile {
  schemaVersion: 2;
  callsign: string;
  credits: number;
  totalKills: number;
  totalSorties: number;
  unlockedAircraft: string[];
  equippedAircraft: string;
  unlockedUpgrades: string[];
  equippedUpgrades: Record<UpgradeSlotId, string | null>;
  missionRecords: Record<MissionId, MissionRecord>;
  completedTutorial: boolean;
  settings: ControlSettings;
}

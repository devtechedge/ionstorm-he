export type GameModeState = 'title' | 'playing' | 'paused' | 'gameover';

export type CameraMode = 'cockpit' | 'chase' | 'wing' | 'tactical' | 'replay';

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

export type MissionId = 'redline' | 'cloudbreak' | 'ion_divide' | 'black_zenith';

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
  baseDrag: number;
  inducedDrag: number;
  wingArea: number;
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
  turnLiftFactor: number;
  maxG: number;
  arenaRadius: number;
}

export interface AircraftState {
  position: Vec3;
  velocity: Vec3;
  quaternion: Quat;
  angularVelocity: Vec3; // local pitch (x), yaw (y), roll (z)
  airspeed: number;
  altitude: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttle: number;
  afterburner: boolean;
  aoaDeg: number;
  gLoad: number;
  energy: number; // specific energy proxy (m)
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
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface EnemyEntity {
  id: string;
  callsign: string;
  archetype: EnemyArchetype;
  position: Vec3;
  velocity: Vec3;
  quaternion: Quat;
  speed: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  shieldFrontBonus: number;
  aiState: AIState;
  stateTimer: number;
  attackTimer: number;
  telegraphTimer: number;
  telegraphActive: boolean;
  fireCooldown: number;
  missileCooldown: number;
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
  velocity: Vec3;
  quaternion: Quat;
  speed: number;
  maxSpeed: number;
  turnRate: number; // rad/s
  targetId: string | null;
  spoofedByFlareId: number | null;
  damage: number;
  life: number;
  maxLife: number;
  seekerFovCos: number;
  proximityRadius: number;
  trailTimer: number;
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
  activeFlash: number;
  damagePerSec: number;
}

export interface WaveDef {
  id: string;
  trigger: 'start' | 'time' | 'kills' | 'objective';
  triggerValue: number;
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
  hazards: Omit<HazardZone, 'pulseTimer' | 'activeFlash'>[];
  structures: Omit<StructureEntity, 'destroyed' | 'active'>[];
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
}

export interface HudProjection {
  id: string;
  label: string;
  x: number; // 0..1 screen normalized
  y: number; // 0..1 screen normalized
  leadX?: number;
  leadY?: number;
  leadVisible?: boolean;
  inFront: boolean;
  distance: number;
  hpRatio: number;
  shieldRatio: number;
  locked: boolean;
  locking: boolean;
  isSelected: boolean;
  friendly: boolean;
  isObjective: boolean;
  archetype: string;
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
    telegraphing: boolean;
    bossPhase?: number;
    components?: Array<{ id: string; label: string; hpPct: number; destroyed: boolean }>;
  } | null;
  incomingMissileWarning: boolean;
  incomingMissileDistance: number;
  threatTelegraph: boolean;
  inStormHazard: boolean;
  hitMarkerTimer: number;
  killBanner: string | null;
  radioMessage: string | null;
  damageFlash: number;
  score: number;
  kills: number;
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
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  damageTaken: number;
  objectivesCompleted: number;
  objectivesTotal: number;
  optionalCompleted: number;
  newUnlock: string | null;
  reason: string;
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
  handedness: 'right' | 'left';
  invertPitch: boolean;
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

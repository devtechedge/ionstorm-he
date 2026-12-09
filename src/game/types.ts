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

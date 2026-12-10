import {
  clamp,
  computeAirDensity,
  computeDragCoefficient,
  computeLiftCoefficient,
  DEFAULT_FLIGHT_PARAMS,
  getAircraftForward,
  getAircraftRight,
  getAircraftUp,
  GRAVITY,
  inverseRotateVecByQuat,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  vecCross,
  vecDot,
  vecLength,
  vecNormalize,
} from './flight';
import type {
  AIManeuver,
  AIState,
  EnemyArchetype,
  EnemyEntity,
  Vec3,
  WingmanCommand,
} from './types';

export interface ArchetypeSpec {
  name: string;
  hp: number;
  shield: number;
  shieldFrontBonus: number;
  mass: number;
  maxThrust: number;
  wingArea: number;
  baseDragCoeff: number;
  inducedDragFactor: number;
  stallSpeed: number;
  stallAoADeg: number;
  maxG: number;
  maxSpeed: number;
  minSpeed: number;
  turnRate: number;
  accel: number;
  drag: number;
  preferredRange: number;
  radarRange: number;
  radius: number;
  scoreValue: number;
  fireCooldown: number;
  missileCooldown: number;
  flareCount: number;
  projectileDamage: number;
  projectileSpeed: number;
  projectileKind: 'enemy_bolt' | 'enemy_lance' | 'boss_orb';
  supportsCloak?: boolean;
}

export const ENEMY_SPECS: Record<EnemyArchetype, ArchetypeSpec> = {
  scout: {
    name: 'Vesper Scout',
    hp: 45,
    shield: 0,
    shieldFrontBonus: 0,
    mass: 6400,
    maxThrust: 96000,
    wingArea: 22,
    baseDragCoeff: 0.03,
    inducedDragFactor: 0.095,
    stallSpeed: 58,
    stallAoADeg: 18,
    maxG: 7.5,
    maxSpeed: 168,
    minSpeed: 64,
    turnRate: 1.65,
    accel: 44,
    drag: 0.0014,
    preferredRange: 420,
    radarRange: 1900,
    radius: 10,
    scoreValue: 180,
    fireCooldown: 2.1,
    missileCooldown: 99,
    flareCount: 1,
    projectileDamage: 5,
    projectileSpeed: 320,
    projectileKind: 'enemy_bolt',
  },
  interceptor: {
    name: 'Kestrel Interceptor',
    hp: 78,
    shield: 28,
    shieldFrontBonus: 0,
    mass: 9800,
    maxThrust: 158000,
    wingArea: 29,
    baseDragCoeff: 0.028,
    inducedDragFactor: 0.088,
    stallSpeed: 62,
    stallAoADeg: 20,
    maxG: 9.0,
    maxSpeed: 186,
    minSpeed: 68,
    turnRate: 1.88,
    accel: 50,
    drag: 0.0013,
    preferredRange: 285,
    radarRange: 2100,
    radius: 11,
    scoreValue: 260,
    fireCooldown: 1.32,
    missileCooldown: 13.5,
    flareCount: 2,
    projectileDamage: 8,
    projectileSpeed: 360,
    projectileKind: 'enemy_bolt',
  },
  lance: {
    name: 'Halberd Lance',
    hp: 95,
    shield: 48,
    shieldFrontBonus: 0,
    mass: 12600,
    maxThrust: 148000,
    wingArea: 30,
    baseDragCoeff: 0.034,
    inducedDragFactor: 0.115,
    stallSpeed: 64,
    stallAoADeg: 17,
    maxG: 6.5,
    maxSpeed: 152,
    minSpeed: 70,
    turnRate: 1.22,
    accel: 36,
    drag: 0.0016,
    preferredRange: 740,
    radarRange: 2450,
    radius: 13,
    scoreValue: 340,
    fireCooldown: 2.65,
    missileCooldown: 11.5,
    flareCount: 1,
    projectileDamage: 16,
    projectileSpeed: 430,
    projectileKind: 'enemy_lance',
  },
  shielded: {
    name: 'Aegis Energy Fighter',
    hp: 130,
    shield: 115,
    shieldFrontBonus: 0.45,
    mass: 13400,
    maxThrust: 178000,
    wingArea: 34,
    baseDragCoeff: 0.032,
    inducedDragFactor: 0.1,
    stallSpeed: 62,
    stallAoADeg: 18.5,
    maxG: 7.5,
    maxSpeed: 176,
    minSpeed: 68,
    turnRate: 1.56,
    accel: 46,
    drag: 0.0014,
    preferredRange: 390,
    radarRange: 2200,
    radius: 14,
    scoreValue: 480,
    fireCooldown: 1.6,
    missileCooldown: 10.5,
    flareCount: 2,
    projectileDamage: 10,
    projectileSpeed: 375,
    projectileKind: 'enemy_bolt',
  },
  phantom: {
    name: 'Mirage Phantom',
    hp: 105,
    shield: 68,
    shieldFrontBonus: 0.15,
    mass: 8900,
    maxThrust: 182000,
    wingArea: 28,
    baseDragCoeff: 0.025,
    inducedDragFactor: 0.082,
    stallSpeed: 60,
    stallAoADeg: 22,
    maxG: 9.5,
    maxSpeed: 204,
    minSpeed: 66,
    turnRate: 2.12,
    accel: 56,
    drag: 0.0012,
    preferredRange: 335,
    radarRange: 2350,
    radius: 12,
    scoreValue: 560,
    fireCooldown: 1.85,
    missileCooldown: 9.8,
    flareCount: 3,
    projectileDamage: 12,
    projectileSpeed: 400,
    projectileKind: 'enemy_lance',
    supportsCloak: true,
  },
  guardian: {
    name: 'Bastion Guardian',
    hp: 340,
    shield: 185,
    shieldFrontBonus: 0.25,
    mass: 42000,
    maxThrust: 295000,
    wingArea: 84,
    baseDragCoeff: 0.055,
    inducedDragFactor: 0.14,
    stallSpeed: 40,
    stallAoADeg: 16,
    maxG: 4.0,
    maxSpeed: 88,
    minSpeed: 44,
    turnRate: 0.56,
    accel: 18,
    drag: 0.0022,
    preferredRange: 640,
    radarRange: 2400,
    radius: 28,
    scoreValue: 950,
    fireCooldown: 1.8,
    missileCooldown: 9.2,
    flareCount: 2,
    projectileDamage: 13,
    projectileSpeed: 330,
    projectileKind: 'enemy_bolt',
  },
  boss_archon: {
    name: 'Archon-IX Dreadwing',
    hp: 1220,
    shield: 560,
    shieldFrontBonus: 0.35,
    mass: 78000,
    maxThrust: 660000,
    wingArea: 145,
    baseDragCoeff: 0.045,
    inducedDragFactor: 0.125,
    stallSpeed: 50,
    stallAoADeg: 17.5,
    maxG: 5.0,
    maxSpeed: 124,
    minSpeed: 54,
    turnRate: 0.78,
    accel: 24,
    drag: 0.0018,
    preferredRange: 580,
    radarRange: 2800,
    radius: 44,
    scoreValue: 3500,
    fireCooldown: 1.12,
    missileCooldown: 7.8,
    flareCount: 4,
    projectileDamage: 16,
    projectileSpeed: 375,
    projectileKind: 'boss_orb',
  },
};

export function createEnemyEntity(
  id: string,
  callsign: string,
  archetype: EnemyArchetype,
  position: Vec3,
  difficultyMult = 1.0,
  seedOffset = 0,
  isFriendly = false,
  isObjectiveTarget = false
): EnemyEntity {
  const spec = ENEMY_SPECS[archetype];
  const hpScaled = Math.round(spec.hp * (isFriendly ? 1.55 : difficultyMult));
  const shieldScaled = Math.round(spec.shield * (isFriendly ? 1.35 : difficultyMult));
  const components =
    archetype === 'boss_archon'
      ? [
          {
            id: `${id}_gen_l`,
            label: 'Port Ion Generator',
            offset: { x: -34, y: 2, z: -4 },
            hitboxRadius: 15,
            halfExtents: { x: 11, y: 7, z: 16 },
            effect: 'shield_regen' as const,
            hp: Math.round(240 * difficultyMult),
            maxHp: Math.round(240 * difficultyMult),
            destroyed: false,
          },
          {
            id: `${id}_gen_r`,
            label: 'Starboard Ion Generator',
            offset: { x: 34, y: 2, z: -4 },
            hitboxRadius: 15,
            halfExtents: { x: 11, y: 7, z: 16 },
            effect: 'fire_rate' as const,
            hp: Math.round(240 * difficultyMult),
            maxHp: Math.round(240 * difficultyMult),
            destroyed: false,
          },
          {
            id: `${id}_core`,
            label: 'Dorsal Shield Relay',
            offset: { x: 0, y: 12, z: 8 },
            hitboxRadius: 14,
            halfExtents: { x: 9, y: 9, z: 12 },
            effect: 'shield_regen' as const,
            hp: Math.round(200 * difficultyMult),
            maxHp: Math.round(200 * difficultyMult),
            destroyed: false,
          },
        ]
      : archetype === 'guardian'
        ? [
            {
              id: `${id}_turret_l`,
              label: 'Port Defense Node',
              offset: { x: -18, y: 3, z: 0 },
              hitboxRadius: 10,
              halfExtents: { x: 8, y: 6, z: 9 },
              effect: 'defense_turret' as const,
              hp: Math.round(90 * difficultyMult),
              maxHp: Math.round(90 * difficultyMult),
              destroyed: false,
            },
            {
              id: `${id}_turret_r`,
              label: 'Starboard Defense Node',
              offset: { x: 18, y: 3, z: 0 },
              hitboxRadius: 10,
              halfExtents: { x: 8, y: 6, z: 9 },
              effect: 'defense_turret' as const,
              hp: Math.round(90 * difficultyMult),
              maxHp: Math.round(90 * difficultyMult),
              destroyed: false,
            },
          ]
        : [];

  const startSpeed = (spec.minSpeed + spec.maxSpeed) * 0.62;
  return {
    id,
    callsign,
    archetype,
    position: { ...position },
    prevPosition: { ...position },
    velocity: { x: 0, y: 0, z: startSpeed },
    quaternion: { x: 0, y: 1, z: 0, w: 0 },
    prevQuaternion: { x: 0, y: 1, z: 0, w: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    speed: startSpeed,
    aoaDeg: 1.5,
    sideslipDeg: 0,
    gLoad: 1.0,
    energy: position.y + (startSpeed * startSpeed) / (2 * GRAVITY),
    stalling: false,
    closureRate: 0,
    aspectAngleDeg: 180,
    hp: hpScaled,
    maxHp: hpScaled,
    shield: shieldScaled,
    maxShield: shieldScaled,
    shieldFrontBonus: spec.shieldFrontBonus,
    aiState: 'patrol',
    maneuver: 'cruise',
    stateTimer: 1.4 + (seedOffset % 3) * 0.6,
    maneuverTimer: 1.8 + (seedOffset % 4) * 0.4,
    attackTimer: 0,
    telegraphTimer: 0,
    telegraphActive: false,
    fireCooldown: 1.1 + (seedOffset % 4) * 0.35,
    missileCooldown: spec.missileCooldown * (0.65 + (seedOffset % 3) * 0.2),
    flareCount: spec.flareCount,
    flareCooldown: 0,
    cloakActive: false,
    cloakTimer: 0,
    cloakCooldown: 7.0 + (seedOffset % 4),
    hasAttackToken: false,
    targetId: isFriendly ? '' : 'player',
    orbitDir: seedOffset % 2 === 0 ? 1 : -1,
    orbitAngle: (seedOffset * 1.37) % (Math.PI * 2),
    preferredRange: spec.preferredRange,
    turnRate: spec.turnRate,
    maxSpeed: spec.maxSpeed,
    minSpeed: spec.minSpeed,
    radarRange: spec.radarRange,
    trackQuality: 0.7,
    lastKnownTargetPos: { ...position },
    memoryTimer: 0,
    rwrThreatDir: null,
    radius: spec.radius,
    scoreValue: spec.scoreValue,
    hitFlash: 0,
    koTimer: 0,
    bossPhase: 1,
    components,
    isFriendly,
    isObjectiveTarget,
  };
}

export interface AIDecision {
  fireProjectile: boolean;
  fireMissile: boolean;
  deployFlare: boolean;
  telegraphStarted: boolean;
  bossPhaseChanged: boolean;
  cloakToggled: boolean;
}

export function selectNextAIState(
  enemy: EnemyEntity,
  distToTarget: number,
  targetHpRatio: number
): AIState {
  const hpRatio = enemy.hp / Math.max(enemy.maxHp, 1);

  if (enemy.archetype === 'boss_archon') {
    if (distToTarget > 980) return 'approach';
    if (enemy.hasAttackToken && distToTarget < 1150) return 'attack';
    return 'regroup';
  }

  if (enemy.isFriendly) {
    if (distToTarget < 290) return 'evade';
    if (distToTarget < 1050) return 'support';
    return 'approach';
  }

  if (hpRatio < 0.24 && enemy.archetype !== 'guardian' && enemy.stateTimer <= 0) {
    return enemy.archetype === 'phantom' ? 'evade' : 'retreat';
  }

  if (distToTarget > enemy.radarRange) {
    return 'patrol';
  }
  if (distToTarget > enemy.preferredRange * 1.9) {
    return enemy.aiState === 'patrol' ? 'detect' : 'approach';
  }
  if (distToTarget < enemy.preferredRange * 0.42 && enemy.archetype !== 'guardian') {
    return 'evade';
  }
  if (enemy.hasAttackToken) {
    return targetHpRatio > 0 ? 'attack' : 'regroup';
  }
  return enemy.archetype === 'lance' ? 'support' : 'regroup';
}

/**
 * Selects a tactical Basic Fighter Maneuver (BFM) from archetype, relative energy,
 * altitude difference, distance, and incoming missile threat.
 */
export function selectManeuver(
  enemy: EnemyEntity,
  distToTarget: number,
  altDiff: number,
  energyDiff: number,
  missileThreatened: boolean,
  wingmanCommand?: WingmanCommand | null
): AIManeuver {
  if (missileThreatened && enemy.archetype !== 'guardian') {
    return 'missile_evade';
  }
  if (enemy.isFriendly && wingmanCommand) {
    switch (wingmanCommand) {
      case 'regroup':
        return 'formation';
      case 'attack_target':
        return distToTarget < 240 ? 'lag_pursuit' : 'lead_pursuit';
      case 'defend_objective':
        return distToTarget < 320 ? 'lead_pursuit' : 'bracket';
      case 'cover_me':
        return distToTarget < 300 ? 'high_yo_yo' : 'lead_pursuit';
      case 'engage_nearest':
        break;
    }
  }
  if (enemy.aiState === 'retreat') return 'disengage';
  if (enemy.aiState === 'patrol' || enemy.aiState === 'detect') return 'cruise';

  if (enemy.aiState === 'evade') {
    if (distToTarget < 240 && enemy.archetype === 'interceptor') return 'scissors';
    return 'break_turn';
  }

  if (enemy.aiState === 'regroup' || enemy.aiState === 'support') {
    if (enemy.archetype === 'lance') return 'lag_pursuit';
    if (enemy.archetype === 'shielded' && energyDiff < -80) return 'low_yo_yo';
    return 'bracket';
  }

  // Attack & approach BFM choices
  switch (enemy.archetype) {
    case 'scout':
      return distToTarget < 380 ? 'disengage' : 'pure_pursuit';
    case 'interceptor':
      if (altDiff < -90 && energyDiff > 0) return 'high_yo_yo';
      if (distToTarget < 240) return 'lag_pursuit';
      return 'lead_pursuit';
    case 'lance':
      return distToTarget < 520 ? 'disengage' : 'lag_pursuit';
    case 'shielded':
      return energyDiff < -120 ? 'low_yo_yo' : 'lead_pursuit';
    case 'phantom':
      return enemy.cloakActive ? 'bracket' : 'reengage';
    case 'guardian':
      return 'cruise';
    case 'boss_archon':
      return enemy.bossPhase === 3 ? 'bracket' : 'lag_pursuit';
  }
}

/**
 * Computes measurable combat modifiers from Archon-IX / Guardian surviving components.
 */
export function getComponentModifiers(enemy: EnemyEntity): {
  shieldRegenRate: number;
  fireRateMult: number;
  turretActiveCount: number;
} {
  if (enemy.components.length === 0) {
    return { shieldRegenRate: enemy.maxShield > 0 ? 3.2 : 0, fireRateMult: 1.0, turretActiveCount: 0 };
  }
  const aliveShieldGens = enemy.components.filter((c) => !c.destroyed && c.effect === 'shield_regen').length;
  const aliveFireGen = enemy.components.some((c) => !c.destroyed && c.effect === 'fire_rate');
  const aliveTurrets = enemy.components.filter((c) => !c.destroyed && c.effect === 'defense_turret').length;

  return {
    shieldRegenRate: aliveShieldGens * 5.2,
    fireRateMult: enemy.archetype === 'boss_archon' ? (aliveFireGen ? 1.0 : 1.55) : 1.0 + (2 - aliveTurrets) * 0.25,
    turretActiveCount: aliveTurrets,
  };
}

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
import { computeGunInterceptTime } from './weapons';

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
    maxSpeed: 212,
    minSpeed: 72,
    turnRate: 1.18,
    accel: 44,
    drag: 0.0014,
    preferredRange: 420,
    radarRange: 1900,
    radius: 10,
    scoreValue: 180,
    fireCooldown: 2.1,
    missileCooldown: 99,
    flareCount: 1,
    projectileDamage: 7,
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
    maxSpeed: 258,
    minSpeed: 78,
    turnRate: 1.32,
    accel: 50,
    drag: 0.0013,
    preferredRange: 285,
    radarRange: 2100,
    radius: 11,
    scoreValue: 260,
    fireCooldown: 1.32,
    missileCooldown: 13.5,
    flareCount: 2,
    projectileDamage: 11,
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
    maxSpeed: 222,
    minSpeed: 82,
    turnRate: 0.95,
    accel: 36,
    drag: 0.0016,
    preferredRange: 740,
    radarRange: 2450,
    radius: 13,
    scoreValue: 340,
    fireCooldown: 2.65,
    missileCooldown: 11.5,
    flareCount: 1,
    projectileDamage: 20,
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
    maxSpeed: 238,
    minSpeed: 78,
    turnRate: 1.1,
    accel: 46,
    drag: 0.0014,
    preferredRange: 390,
    radarRange: 2200,
    radius: 14,
    scoreValue: 480,
    fireCooldown: 1.6,
    missileCooldown: 10.5,
    flareCount: 2,
    projectileDamage: 13,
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
    maxSpeed: 280,
    minSpeed: 78,
    turnRate: 1.38,
    accel: 56,
    drag: 0.0012,
    preferredRange: 335,
    radarRange: 2350,
    radius: 12,
    scoreValue: 560,
    fireCooldown: 1.85,
    missileCooldown: 9.8,
    flareCount: 3,
    projectileDamage: 15,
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
    maxSpeed: 128,
    minSpeed: 52,
    turnRate: 0.48,
    accel: 18,
    drag: 0.0022,
    preferredRange: 640,
    radarRange: 2400,
    radius: 28,
    scoreValue: 950,
    fireCooldown: 1.8,
    missileCooldown: 9.2,
    flareCount: 2,
    projectileDamage: 17,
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
    maxSpeed: 168,
    minSpeed: 62,
    turnRate: 0.66,
    accel: 24,
    drag: 0.0018,
    preferredRange: 580,
    radarRange: 2800,
    radius: 44,
    scoreValue: 3500,
    fireCooldown: 1.12,
    missileCooldown: 7.8,
    flareCount: 4,
    projectileDamage: 20,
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

export const ENEMY_ARENA_RADIUS = 3400;
export const ARENA_GOAL_MARGIN = 500;

/**
 * Keeps an AI goal inside the combat arena so disengaging or retreating aircraft turn
 * back before leaving radar and missile seeker range.
 */
export function clampGoalToArena(goal: Vec3, arenaRadius = ENEMY_ARENA_RADIUS): Vec3 {
  const maxRadius = arenaRadius - ARENA_GOAL_MARGIN;
  const dist = Math.hypot(goal.x, goal.z);
  if (dist <= maxRadius || dist < 1e-6) return goal;
  const scale = maxRadius / dist;
  return { x: goal.x * scale, y: goal.y, z: goal.z * scale };
}

/**
 * Steps a single enemy or friendly wingman with aerodynamic velocity inertia,
 * sensor track quality, tactical BFM maneuvers, countermeasures, and telegraphing.
 */
export function stepEnemyAI(
  enemy: EnemyEntity,
  targetPos: Vec3,
  targetVel: Vec3,
  allEnemies: readonly EnemyEntity[],
  dt: number,
  simTime: number,
  options: {
    incomingMissilePos?: Vec3 | null;
    wingmanCommand?: WingmanCommand | null;
    ionInterference?: number;
    targetHpRatio?: number;
    airDensityMult?: number;
    groundHeightAt?: (x: number, z: number) => number;
  } = {}
): AIDecision {
  const decision: AIDecision = {
    fireProjectile: false,
    fireMissile: false,
    deployFlare: false,
    telegraphStarted: false,
    bossPhaseChanged: false,
    cloakToggled: false,
  };

  enemy.prevPosition.x = enemy.position.x;
  enemy.prevPosition.y = enemy.position.y;
  enemy.prevPosition.z = enemy.position.z;
  enemy.prevQuaternion.x = enemy.quaternion.x;
  enemy.prevQuaternion.y = enemy.quaternion.y;
  enemy.prevQuaternion.z = enemy.quaternion.z;
  enemy.prevQuaternion.w = enemy.quaternion.w;

  if (enemy.koTimer > 0) {
    const tumble = quatFromAxisAngle({ x: 0.7, y: 0.2, z: 0.6 }, 3.8 * dt);
    enemy.quaternion = quatNormalize(quatMultiply(enemy.quaternion, tumble));
    enemy.position.x += enemy.velocity.x * dt * 0.65;
    enemy.position.y += (enemy.velocity.y - 48 * dt) * dt;
    enemy.position.z += enemy.velocity.z * dt * 0.65;
    const koGround = options.groundHeightAt?.(enemy.position.x, enemy.position.z);
    if (koGround !== undefined && enemy.position.y < koGround) {
      enemy.position.y = koGround;
      enemy.velocity.x *= 0.5;
      enemy.velocity.z *= 0.5;
      enemy.velocity.y = 0;
    }
    enemy.koTimer = Math.max(0, enemy.koTimer - dt);
    return decision;
  }

  enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
  enemy.stateTimer -= dt;
  enemy.maneuverTimer -= dt;
  enemy.fireCooldown = Math.max(0, enemy.fireCooldown - dt);
  enemy.missileCooldown = Math.max(0, enemy.missileCooldown - dt);
  enemy.flareCooldown = Math.max(0, enemy.flareCooldown - dt);

  const compMods = getComponentModifiers(enemy);

  // Boss phase management & shield regeneration strictly tied to surviving generators
  if (enemy.archetype === 'boss_archon') {
    const aliveGens = enemy.components.filter((c) => !c.destroyed).length;
    const hpRatio = enemy.hp / Math.max(enemy.maxHp, 1);
    const nextPhase: 1 | 2 | 3 =
      hpRatio < 0.34 || aliveGens === 0 ? 3 : hpRatio < 0.68 || aliveGens === 1 ? 2 : 1;
    if (nextPhase !== enemy.bossPhase) {
      enemy.bossPhase = nextPhase;
      decision.bossPhaseChanged = true;
      if (nextPhase === 2) enemy.shield = Math.min(enemy.maxShield, enemy.shield + 140);
      if (nextPhase === 3) enemy.shield = Math.min(enemy.maxShield, enemy.shield + 70);
    } else if (compMods.shieldRegenRate > 0 && enemy.shield < enemy.maxShield) {
      enemy.shield = Math.min(enemy.maxShield, enemy.shield + compMods.shieldRegenRate * dt);
    }
  } else if (enemy.maxShield > 0 && enemy.hitFlash <= 0 && enemy.shield < enemy.maxShield) {
    enemy.shield = Math.min(enemy.maxShield, enemy.shield + compMods.shieldRegenRate * dt);
  }

  // Mirage Phantom camouflage cycle
  if (enemy.archetype === 'phantom') {
    enemy.cloakCooldown -= dt;
    if (enemy.cloakActive) {
      enemy.cloakTimer -= dt;
      if (enemy.cloakTimer <= 0 || enemy.fireCooldown < 0.3) {
        enemy.cloakActive = false;
        enemy.cloakCooldown = 9.0;
        decision.cloakToggled = true;
      }
    } else if (enemy.cloakCooldown <= 0 && (enemy.aiState === 'evade' || enemy.aiState === 'regroup')) {
      enemy.cloakActive = true;
      enemy.cloakTimer = 3.2;
      decision.cloakToggled = true;
    }
  }

  // Sensor detection & target memory
  const dx = targetPos.x - enemy.position.x;
  const dy = targetPos.y - enemy.position.y;
  const dz = targetPos.z - enemy.position.z;
  const dist = Math.hypot(dx, dy, dz);
  const interference = options.ionInterference ?? 0;
  const effectiveRadar = enemy.radarRange * (1 - interference * 0.25);

  if (dist <= effectiveRadar) {
    enemy.trackQuality = clamp(1 - (dist / effectiveRadar) * 0.45 - interference * 0.22, 0.25, 1);
    enemy.lastKnownTargetPos = { ...targetPos };
    enemy.memoryTimer = 5.0;
  } else {
    enemy.trackQuality = Math.max(0, enemy.trackQuality - dt * 0.25);
    enemy.memoryTimer = Math.max(0, enemy.memoryTimer - dt);
  }
  const activeGoalTarget = enemy.memoryTimer > 0 && enemy.lastKnownTargetPos ? enemy.lastKnownTargetPos : targetPos;

  // Incoming missile threat & countermeasure reaction
  const missileThreatPos = options.incomingMissilePos ?? null;
  if (missileThreatPos) {
    enemy.rwrThreatDir = vecNormalize({
      x: missileThreatPos.x - enemy.position.x,
      y: missileThreatPos.y - enemy.position.y,
      z: missileThreatPos.z - enemy.position.z,
    });
    const mDist = Math.hypot(
      missileThreatPos.x - enemy.position.x,
      missileThreatPos.y - enemy.position.y,
      missileThreatPos.z - enemy.position.z
    );
    if (mDist < 420 && enemy.flareCount > 0 && enemy.flareCooldown <= 0) {
      enemy.flareCount--;
      enemy.flareCooldown = 5.5;
      decision.deployFlare = true;
    }
  } else {
    enemy.rwrThreatDir = null;
  }

  // Relative energy, closure rate & aspect angle geometry
  const targetSpeed = Math.hypot(targetVel.x, targetVel.y, targetVel.z);
  const targetEnergy = targetPos.y + (targetSpeed * targetSpeed) / (2 * GRAVITY);
  enemy.energy = enemy.position.y + (enemy.speed * enemy.speed) / (2 * GRAVITY);
  const energyDiff = enemy.energy - targetEnergy;
  const altDiff = enemy.position.y - targetPos.y;
  const toTargetUnit = dist > 0.01 ? { x: dx / dist, y: dy / dist, z: dz / dist } : { x: 0, y: 0, z: -1 };
  const relVel = {
    x: enemy.velocity.x - targetVel.x,
    y: enemy.velocity.y - targetVel.y,
    z: enemy.velocity.z - targetVel.z,
  };
  enemy.closureRate = vecDot(relVel, toTargetUnit); // positive when closing
  const targetVelDir = targetSpeed > 5 ? vecNormalize(targetVel) : toTargetUnit;
  enemy.aspectAngleDeg = (Math.acos(clamp(vecDot(targetVelDir, toTargetUnit), -1, 1)) * 180) / Math.PI;

  const targetHpRatio = clamp(options.targetHpRatio ?? 1.0, 0, 1);

  if (enemy.stateTimer <= 0) {
    const nextState = selectNextAIState(enemy, dist, targetHpRatio);
    if (nextState !== enemy.aiState) {
      enemy.aiState = nextState;
      if (nextState === 'evade' || nextState === 'regroup') {
        enemy.orbitDir *= -1;
      }
    }
    enemy.stateTimer = enemy.aiState === 'attack' ? 3.0 : enemy.aiState === 'evade' ? 2.2 : 1.7;
  }

  // Disengage if severely energy-disadvantaged and damaged
  if (
    !enemy.isFriendly &&
    enemy.archetype !== 'guardian' &&
    enemy.archetype !== 'boss_archon' &&
    energyDiff < -320 &&
    enemy.hp / Math.max(enemy.maxHp, 1) < 0.45 &&
    !missileThreatPos
  ) {
    enemy.aiState = 'retreat';
    enemy.maneuver = 'disengage';
    enemy.maneuverTimer = 2.0;
  } else if (enemy.maneuverTimer <= 0 || missileThreatPos) {
    enemy.maneuver = selectManeuver(
      enemy,
      dist,
      altDiff,
      energyDiff,
      Boolean(missileThreatPos),
      options.wingmanCommand
    );
    enemy.maneuverTimer = enemy.maneuver === 'scissors' ? 1.1 : 1.8;
    if (enemy.maneuver === 'scissors') enemy.orbitDir *= -1;
  }

  // Compute maneuver-specific waypoint goal using real relative geometry (closure, aspect, side axis)
  const toTarget = vecNormalize({ x: activeGoalTarget.x - enemy.position.x, y: activeGoalTarget.y - enemy.position.y, z: activeGoalTarget.z - enemy.position.z });
  const sideAxis = vecNormalize(vecCross({ x: toTarget.x, y: 0, z: toTarget.z }, { x: 0, y: 1, z: 0 }));
  const closureTimeScale = enemy.closureRate > 40 ? clamp(dist / Math.max(enemy.closureRate, 120), 0.15, 1.1) : clamp(dist / 420, 0.15, 1.35);
  const leadPt: Vec3 = {
    x: activeGoalTarget.x + targetVel.x * closureTimeScale * 0.65,
    y: activeGoalTarget.y + targetVel.y * closureTimeScale * 0.45,
    z: activeGoalTarget.z + targetVel.z * closureTimeScale * 0.65,
  };

  let goal: Vec3;
  switch (enemy.maneuver) {
    case 'missile_evade': {
      // Notch perpendicular to missile line of sight with dive/climb weave
      const tDir = enemy.rwrThreatDir ?? toTarget;
      const notch = vecNormalize(vecCross(tDir, { x: 0, y: 1, z: 0 }));
      goal = {
        x: enemy.position.x + notch.x * enemy.orbitDir * 520,
        y: clamp(enemy.position.y + Math.sin(simTime * 3.1 + enemy.orbitAngle) * 200, 220, 1600),
        z: enemy.position.z + notch.z * enemy.orbitDir * 520,
      };
      break;
    }
    case 'high_yo_yo':
      goal = {
        x: leadPt.x + sideAxis.x * enemy.orbitDir * 140,
        y: clamp(enemy.position.y + 210, 280, 1700),
        z: leadPt.z + sideAxis.z * enemy.orbitDir * 140,
      };
      break;
    case 'low_yo_yo':
      goal = {
        x: leadPt.x + sideAxis.x * enemy.orbitDir * 120,
        y: clamp(activeGoalTarget.y - 170, 200, 1400),
        z: leadPt.z + sideAxis.z * enemy.orbitDir * 120,
      };
      break;
    case 'scissors':
      goal = {
        x: activeGoalTarget.x + sideAxis.x * Math.sin(simTime * 2.4 + enemy.orbitAngle) * 260,
        y: clamp(activeGoalTarget.y + Math.cos(simTime * 1.9) * 85, 220, 1550),
        z: activeGoalTarget.z + sideAxis.z * Math.sin(simTime * 2.4 + enemy.orbitAngle) * 260,
      };
      break;
    case 'break_turn': {
      const away = vecNormalize({ x: -dx, y: 0, z: -dz });
      goal = {
        x: enemy.position.x + (away.x * 0.45 + sideAxis.x * enemy.orbitDir * 0.89) * 440,
        y: clamp(enemy.position.y + Math.sin(simTime * 1.5 + enemy.orbitAngle) * 150, 240, 1580),
        z: enemy.position.z + (away.z * 0.45 + sideAxis.z * enemy.orbitDir * 0.89) * 440,
      };
      break;
    }
    case 'disengage': {
      const away = vecNormalize({ x: -dx, y: 0.25, z: -dz });
      goal = {
        x: enemy.position.x + away.x * 860,
        y: clamp(enemy.position.y + 180, 320, 1700),
        z: enemy.position.z + away.z * 860,
      };
      break;
    }
    case 'lag_pursuit':
      goal = {
        x: activeGoalTarget.x - targetVel.x * 0.8 + sideAxis.x * enemy.orbitDir * 170,
        y: clamp(activeGoalTarget.y + 60, 240, 1650),
        z: activeGoalTarget.z - targetVel.z * 0.8 + sideAxis.z * enemy.orbitDir * 170,
      };
      break;
    case 'lead_pursuit':
      goal = {
        x: leadPt.x + sideAxis.x * enemy.orbitDir * 52,
        y: clamp(leadPt.y, 220, 1650),
        z: leadPt.z + sideAxis.z * enemy.orbitDir * 52,
      };
      break;
    case 'pure_pursuit':
      goal = {
        x: activeGoalTarget.x + sideAxis.x * enemy.orbitDir * 40,
        y: clamp(activeGoalTarget.y, 220, 1650),
        z: activeGoalTarget.z + sideAxis.z * enemy.orbitDir * 40,
      };
      break;
    case 'formation':
      goal = {
        x: targetPos.x + 85,
        y: clamp(targetPos.y + 12, 220, 1650),
        z: targetPos.z + 55,
      };
      break;
    case 'bracket':
    case 'reengage': {
      enemy.orbitAngle += (enemy.archetype === 'boss_archon' ? 0.34 : 0.56) * enemy.orbitDir * dt;
      const rad = enemy.preferredRange * (enemy.archetype === 'boss_archon' ? 0.96 : 0.88);
      goal = {
        x: activeGoalTarget.x + Math.cos(enemy.orbitAngle) * rad,
        y: clamp(activeGoalTarget.y + Math.sin(simTime * 0.65 + enemy.orbitAngle) * 110, 260, 1600),
        z: activeGoalTarget.z + Math.sin(enemy.orbitAngle) * rad,
      };
      break;
    }
    case 'cruise':
    default: {
      enemy.orbitAngle += 0.25 * enemy.orbitDir * dt;
      goal = {
        x: activeGoalTarget.x + Math.cos(enemy.orbitAngle) * enemy.preferredRange * 1.25,
        y: clamp(activeGoalTarget.y + Math.sin(simTime * 0.45 + enemy.orbitAngle) * 90, 260, 1500),
        z: activeGoalTarget.z + Math.sin(enemy.orbitAngle) * enemy.preferredRange * 1.25,
      };
      break;
    }
  }

  // Soft neighbor separation for readable formations
  let sepX = 0;
  let sepY = 0;
  let sepZ = 0;
  for (let i = 0; i < allEnemies.length; i++) {
    const other = allEnemies[i];
    if (other.id === enemy.id || other.koTimer > 0) continue;
    const ox = enemy.position.x - other.position.x;
    const oy = enemy.position.y - other.position.y;
    const oz = enemy.position.z - other.position.z;
    const od = Math.hypot(ox, oy, oz);
    const minSep = enemy.radius + other.radius + 78;
    if (od > 0.1 && od < minSep) {
      const push = (minSep - od) / minSep;
      sepX += (ox / od) * push * 190;
      sepY += (oy / od) * push * 60;
      sepZ += (oz / od) * push * 190;
    }
  }
  goal.x += sepX;
  goal.y = clamp(goal.y + sepY, 200, 1750);
  goal.z += sepZ;

  // Arena boundary: pull goals back inside the combat box so retreating aircraft cannot
  // outrun the missile seeker or radar range and stall the final kill objective.
  const arenaGoal = clampGoalToArena(goal);
  goal.x = arenaGoal.x;
  goal.z = arenaGoal.z;

  // Shared aerodynamic force dynamics (lift, drag, density, stall, sideslip, gravity & turn energy bleed)
  const spec = ENEMY_SPECS[enemy.archetype];
  const fwd = getAircraftForward(enemy.quaternion);
  const desiredDir = vecNormalize({
    x: goal.x - enemy.position.x,
    y: goal.y - enemy.position.y,
    z: goal.z - enemy.position.z,
  });
  const dot = clamp(vecDot(fwd, desiredDir), -1, 1);
  const angle = Math.acos(dot);
  let turnApplied = 0;
  const rho = computeAirDensity(enemy.position.y, options.airDensityMult ?? 1.0);
  const speedBefore = Math.max(24, Math.hypot(enemy.velocity.x, enemy.velocity.y, enemy.velocity.z));
  const qDynPre = 0.5 * rho * speedBefore * speedBefore;
  const controlAuthority = clamp((speedBefore / Math.max(spec.stallSpeed, 40)) ** 0.7, 0.48, 1.18);
  const stallTurnPenalty = enemy.stalling ? 0.52 : 1.0;

  if (angle > 0.002) {
    const axisRaw = vecCross(fwd, desiredDir);
    const axisLen = vecLength(axisRaw);
    if (axisLen > 1e-4) {
      const axis = { x: axisRaw.x / axisLen, y: axisRaw.y / axisLen, z: axisRaw.z / axisLen };
      const phaseBoost = enemy.archetype === 'boss_archon' && enemy.bossPhase === 3 ? 1.25 : 1.0;
      // Fly-by-wire AoA limiter: when a turn would rotate the nose further away from the velocity
      // vector, cap the rate so the wing stays below critical AoA. Without this the nose outruns
      // the flight path, AoA pegs at the clamp, stall drag collapses speed to minSpeed and the AI
      // drifts far behind the fight.
      const velDirNow = vecNormalize(enemy.velocity);
      const towardVelAxis = vecCross(fwd, velDirNow);
      const aoaNowDeg = (Math.acos(clamp(vecDot(fwd, velDirNow), -1, 1)) * 180) / Math.PI;
      const rateScale = vecDot(axis, towardVelAxis) < 0 ? clamp((spec.stallAoADeg - 3.5 - aoaNowDeg) / 8, 0.08, 1) : 1;
      const desiredRate = Math.min(angle / Math.max(dt, 0.001), enemy.turnRate * phaseBoost * controlAuthority * stallTurnPenalty) * rateScale;
      turnApplied = desiredRate * dt;
      enemy.quaternion = quatNormalize(quatMultiply(quatFromAxisAngle(axis, turnApplied), enemy.quaternion));
      enemy.angularVelocity = {
        x: axis.x * desiredRate,
        y: axis.y * desiredRate,
        z: axis.z * desiredRate,
      };
    }
  } else {
    enemy.angularVelocity = { x: 0, y: 0, z: 0 };
  }

  const newFwd = getAircraftForward(enemy.quaternion);
  const newUp = getAircraftUp(enemy.quaternion);
  const newRight = getAircraftRight(enemy.quaternion);
  const turnDemand = turnApplied / Math.max(dt, 0.001);

  // Decompose velocity into body frame to compute true AoA & sideslip
  const localVel = inverseRotateVecByQuat(enemy.velocity, enemy.quaternion);
  const forwardAir = Math.max(-localVel.z, 1);
  const aoaRad = clamp(Math.atan2(-localVel.y, Math.max(forwardAir, 14)), -0.58, 0.68);
  const sideslipRad = clamp(Math.atan2(localVel.x, Math.max(forwardAir, 14)), -0.45, 0.45);
  const aoaDeg = (aoaRad * 180) / Math.PI;
  const sideslipDeg = (sideslipRad * 180) / Math.PI;

  const aeroParams = {
    ...DEFAULT_FLIGHT_PARAMS,
    mass: spec.mass,
    maxThrust: spec.maxThrust,
    wingArea: spec.wingArea,
    baseDragCoeff: spec.baseDragCoeff,
    inducedDragFactor: spec.inducedDragFactor,
    stallAoADeg: spec.stallAoADeg,
    stallSpeed: spec.stallSpeed,
    maxG: spec.maxG,
    maxSpeed: spec.maxSpeed,
    overspeedDragStart: spec.maxSpeed * 0.9,
  };

  // Lift & drag from shared coefficient curves + turn-induced load factor bleed (coupled consistently)
  const { cl, stallFactor } = computeLiftCoefficient(aoaRad, aeroParams);
  const turnClBoost = clamp(turnDemand * 0.55, 0, 0.9);
  const effectiveCl = clamp(
    cl + Math.sign(cl || 1) * turnClBoost * 0.45,
    -aeroParams.maxCL,
    aeroParams.maxCL
  );
  const cd = computeDragCoefficient(
    effectiveCl,
    stallFactor,
    speedBefore,
    enemy.maneuver === 'lag_pursuit' && enemy.closureRate > 60,
    aeroParams
  );

  const velDir = vecNormalize(enemy.velocity);
  const liftMag = clamp(qDynPre * spec.wingArea * effectiveCl, -spec.mass * GRAVITY * 3, spec.mass * GRAVITY * spec.maxG);
  const dragMag = qDynPre * spec.wingArea * cd;
  const rawLiftDir = {
    x: newUp.x - velDir.x * vecDot(newUp, velDir),
    y: newUp.y - velDir.y * vecDot(newUp, velDir),
    z: newUp.z - velDir.z * vecDot(newUp, velDir),
  };
  const liftDir = vecLength(rawLiftDir) > 1e-4 ? vecNormalize(rawLiftDir) : newUp;

  // Lateral keel weathercock restoring force + thrust demand scaled by maneuver
  const sideForceMag = -qDynPre * spec.wingArea * 0.48 * sideslipRad;
  let throttleCmd =
    enemy.maneuver === 'missile_evade' || enemy.maneuver === 'break_turn' || enemy.maneuver === 'disengage'
      ? 1.18
      : enemy.maneuver === 'high_yo_yo' || enemy.maneuver === 'formation'
        ? 1.04
        : enemy.maneuver === 'lag_pursuit' && enemy.closureRate > 55
          ? 0.45
          : 1.0;
  // Energy governor: rebuild speed after hard turns instead of lingering at minSpeed
  if (enemy.speed < spec.maxSpeed * 0.8) {
    throttleCmd = Math.max(throttleCmd, 1.18);
  }
  const densityThrustFactor = clamp(0.68 + 0.32 * (rho / 1.225), 0.65, 1.05);
  const thrustMag = spec.maxThrust * throttleCmd * densityThrustFactor;

  // Gentle auto-trim lift only helps near-level, low-AoA cruise; hard pulls must bleed energy
  const trimGate = Math.abs(aoaDeg) < 8 && Math.abs(newUp.y) > 0.8 ? 0.6 : 0.15;
  const trimLift = Math.max(0, spec.mass * GRAVITY * newUp.y - liftMag) * trimGate;
  const invMass = 1 / spec.mass;
  const fx = newFwd.x * thrustMag - velDir.x * dragMag + liftDir.x * (liftMag + trimLift) + newRight.x * sideForceMag;
  const fy = newFwd.y * thrustMag - velDir.y * dragMag + liftDir.y * (liftMag + trimLift) + newRight.y * sideForceMag - spec.mass * GRAVITY;
  const fz = newFwd.z * thrustMag - velDir.z * dragMag + liftDir.z * (liftMag + trimLift) + newRight.z * sideForceMag;

  let vx = enemy.velocity.x + fx * invMass * dt;
  let vy = enemy.velocity.y + fy * invMass * dt;
  let vz = enemy.velocity.z + fz * invMass * dt;

  // Wing-alignment cohesion keeps flight paths coherent without erasing sideslip or inertia;
  // a lower rate lets velocity lag the nose through hard turns so energy fighting matters.
  const rawSpd = Math.hypot(vx, vy, vz);
  const clampedSpd = clamp(rawSpd, spec.minSpeed, spec.maxSpeed);
  if (rawSpd > 0.01 && Math.abs(rawSpd - clampedSpd) > 0.01) {
    const s = clampedSpd / rawSpd;
    vx *= s;
    vy *= s;
    vz *= s;
  }
  const cohesion = 1 - Math.exp(-(enemy.archetype === 'guardian' || enemy.archetype === 'boss_archon' ? 0.9 : 1.4) * dt);
  vx += (newFwd.x * clampedSpd - vx) * cohesion;
  vy += (newFwd.y * clampedSpd - vy) * cohesion;
  vz += (newFwd.z * clampedSpd - vz) * cohesion;

  enemy.velocity.x = vx;
  enemy.velocity.y = vy;
  enemy.velocity.z = vz;
  enemy.speed = Math.hypot(vx, vy, vz);

  enemy.position.x += enemy.velocity.x * dt;
  // Terrain avoidance: keep a hard floor above the ground and force a climb when it is close
  const ground = options.groundHeightAt?.(enemy.position.x, enemy.position.z) ?? -1000;
  const clearance = enemy.position.y - ground;
  if (clearance < 260) {
    enemy.velocity.y = Math.max(enemy.velocity.y, (260 - clearance) * 0.55);
  }
  enemy.position.y = clamp(enemy.position.y + enemy.velocity.y * dt, Math.max(180, ground + 110), 1850);
  enemy.position.z += enemy.velocity.z * dt;

  // Hard perimeter safety net: slide along the arena wall instead of leaving it.
  const horizRadius = Math.hypot(enemy.position.x, enemy.position.z);
  if (horizRadius > ENEMY_ARENA_RADIUS) {
    const nx = enemy.position.x / horizRadius;
    const nz = enemy.position.z / horizRadius;
    enemy.position.x = nx * ENEMY_ARENA_RADIUS;
    enemy.position.z = nz * ENEMY_ARENA_RADIUS;
    const outwardSpeed = enemy.velocity.x * nx + enemy.velocity.z * nz;
    if (outwardSpeed > 0) {
      enemy.velocity.x -= outwardSpeed * nx;
      enemy.velocity.z -= outwardSpeed * nz;
    }
  }

  // True stall flag, AoA, sideslip & normal G-load telemetry
  enemy.aoaDeg = aoaDeg;
  enemy.sideslipDeg = sideslipDeg;
  enemy.stalling = enemy.speed < spec.stallSpeed || (Math.abs(aoaDeg) > spec.stallAoADeg && enemy.speed < spec.maxSpeed * 0.72);
  const normalG = 1 + (turnDemand * enemy.speed) / GRAVITY * 0.19 + Math.abs(sideslipRad) * 1.1;
  enemy.gLoad = clamp(enemy.gLoad + (normalG - enemy.gLoad) * Math.min(1, dt * 8), 0.5, spec.maxG);

  // Telegraph & weapons firing logic
  const aimDot = vecDot(newFwd, toTarget);
  // Gun firing gate: hold fire until the intercept point (real time of flight x track quality)
  // sits inside a tight cone off the nose. Shooting whenever the target is merely in front
  // wasted most rounds on long-range pot shots that could never connect.
  const gunLeadTime = computeGunInterceptTime(enemy.position, targetPos, targetVel, spec.projectileSpeed, enemy.trackQuality);
  const leadDir = vecNormalize({
    x: targetPos.x + targetVel.x * gunLeadTime - enemy.position.x,
    y: targetPos.y + targetVel.y * gunLeadTime - enemy.position.y,
    z: targetPos.z + targetVel.z * gunLeadTime - enemy.position.z,
  });
  const leadDot = vecDot(newFwd, leadDir);
  const isHeavyGunner = enemy.archetype === 'lance' || enemy.archetype === 'boss_archon' || enemy.archetype === 'guardian';
  const fireRange = enemy.archetype === 'lance' ? 1300 : enemy.archetype === 'boss_archon' ? 1100 : enemy.archetype === 'guardian' ? 760 : 620;
  const canSeeTarget = enemy.isFriendly
    ? dist < 1450 && aimDot > 0.5 && options.wingmanCommand !== 'regroup'
    : enemy.hasAttackToken &&
      enemy.trackQuality > 0.2 &&
      dist < fireRange &&
      aimDot > 0.5 &&
      leadDot > (isHeavyGunner ? 0.78 : 0.8);

  if (enemy.telegraphActive) {
    enemy.telegraphTimer -= dt;
    if (enemy.telegraphTimer <= 0) {
      enemy.telegraphActive = false;
      decision.fireProjectile = true;
      const phaseRate =
        enemy.archetype === 'boss_archon'
          ? (enemy.bossPhase === 3 ? 0.65 : enemy.bossPhase === 2 ? 0.82 : 1.0)
          : 1.0;
      enemy.fireCooldown = spec.fireCooldown * phaseRate * compMods.fireRateMult;
    }
  } else if (canSeeTarget && enemy.fireCooldown <= 0 && !enemy.cloakActive) {
    if (enemy.archetype === 'lance' || enemy.archetype === 'boss_archon' || enemy.archetype === 'guardian') {
      enemy.telegraphActive = true;
      enemy.telegraphTimer = enemy.archetype === 'lance' ? 0.65 : 0.52;
      decision.telegraphStarted = true;
    } else {
      decision.fireProjectile = true;
      enemy.fireCooldown = spec.fireCooldown * compMods.fireRateMult;
    }
  }

  if (
    !enemy.isFriendly &&
    enemy.hasAttackToken &&
    enemy.missileCooldown <= 0 &&
    !enemy.cloakActive &&
    dist > 280 &&
    dist < 1400 &&
    aimDot > 0.62 &&
    spec.missileCooldown < 50
  ) {
    decision.fireMissile = true;
    enemy.missileCooldown =
      spec.missileCooldown *
      compMods.fireRateMult *
      (enemy.archetype === 'boss_archon' && enemy.bossPhase === 3 ? 0.72 : 1.0);
  }

  return decision;
}

/**
 * Combat director token allocator: limits simultaneous attackers while prioritizing
 * bosses, guardians, and flanking lances.
 */
export function assignAttackTokens(enemies: EnemyEntity[], maxTokens: number): void {
  const candidates = enemies.filter((e) => !e.isFriendly && e.koTimer <= 0 && e.hp > 0);
  candidates.sort((a, b) => {
    const prio = (e: EnemyEntity) =>
      e.archetype === 'boss_archon' ? 3 : e.archetype === 'guardian' ? 2 : e.archetype === 'lance' ? 1.5 : 1;
    const diff = prio(b) - prio(a);
    if (diff !== 0) return diff;
    return a.fireCooldown - b.fireCooldown;
  });

  for (let i = 0; i < candidates.length; i++) {
    candidates[i].hasAttackToken = i < maxTokens;
  }
}

import {
  clamp,
  getAircraftForward,
  getAircraftRight,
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
    maxSpeed: 168,
    minSpeed: 88,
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
    maxSpeed: 186,
    minSpeed: 96,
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
    maxSpeed: 152,
    minSpeed: 76,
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
    maxSpeed: 176,
    minSpeed: 92,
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
    maxSpeed: 204,
    minSpeed: 108,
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
    maxSpeed: 124,
    minSpeed: 58,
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
              effect: 'defense_turret' as const,
              hp: Math.round(90 * difficultyMult),
              maxHp: Math.round(90 * difficultyMult),
              destroyed: false,
            },
          ]
        : [];

  const startSpeed = (spec.minSpeed + spec.maxSpeed) * 0.55;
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
    gLoad: 1.0,
    energy: position.y + (startSpeed * startSpeed) / (2 * 9.81),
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
  if (enemy.isFriendly && wingmanCommand === 'regroup') {
    return 'formation';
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

  // Relative energy calculation
  const targetSpeed = Math.hypot(targetVel.x, targetVel.y, targetVel.z);
  const targetEnergy = targetPos.y + (targetSpeed * targetSpeed) / (2 * 9.81);
  enemy.energy = enemy.position.y + (enemy.speed * enemy.speed) / (2 * 9.81);
  const energyDiff = enemy.energy - targetEnergy;
  const altDiff = enemy.position.y - targetPos.y;

  if (enemy.stateTimer <= 0) {
    const nextState = selectNextAIState(enemy, dist, 1);
    if (nextState !== enemy.aiState) {
      enemy.aiState = nextState;
      if (nextState === 'evade' || nextState === 'regroup') {
        enemy.orbitDir *= -1;
      }
    }
    enemy.stateTimer = enemy.aiState === 'attack' ? 3.0 : enemy.aiState === 'evade' ? 2.2 : 1.7;
  }

  if (enemy.maneuverTimer <= 0 || missileThreatPos) {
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

  // Compute maneuver-specific waypoint goal
  const toTarget = vecNormalize({ x: activeGoalTarget.x - enemy.position.x, y: activeGoalTarget.y - enemy.position.y, z: activeGoalTarget.z - enemy.position.z });
  const sideAxis = vecNormalize(vecCross({ x: toTarget.x, y: 0, z: toTarget.z }, { x: 0, y: 1, z: 0 }));
  const leadTime = clamp(dist / 420, 0.12, 1.35);
  const leadPt: Vec3 = {
    x: activeGoalTarget.x + targetVel.x * leadTime * 0.65,
    y: activeGoalTarget.y + targetVel.y * leadTime * 0.45,
    z: activeGoalTarget.z + targetVel.z * leadTime * 0.65,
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

  // Aerodynamic turning with bank roll visual & velocity vector inertia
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
  if (angle > 0.002) {
    const axisRaw = vecCross(fwd, desiredDir);
    const axisLen = vecLength(axisRaw);
    if (axisLen > 1e-4) {
      const axis = { x: axisRaw.x / axisLen, y: axisRaw.y / axisLen, z: axisRaw.z / axisLen };
      const phaseBoost = enemy.archetype === 'boss_archon' && enemy.bossPhase === 3 ? 1.25 : 1.0;
      const speedAuthority = clamp(enemy.speed / Math.max(enemy.minSpeed, 40), 0.72, 1.15);
      turnApplied = Math.min(angle, enemy.turnRate * phaseBoost * speedAuthority * dt);
      enemy.quaternion = quatNormalize(quatMultiply(quatFromAxisAngle(axis, turnApplied), enemy.quaternion));
    }
  }

  // Induced drag & gravity energy exchange inside simplified aerodynamic step
  const newFwd = getAircraftForward(enemy.quaternion);
  const newRight = getAircraftRight(enemy.quaternion);
  const turnDemand = turnApplied / Math.max(dt, 0.001);
  const thrustTarget =
    enemy.maneuver === 'missile_evade' || enemy.maneuver === 'break_turn' || enemy.maneuver === 'disengage'
      ? spec.accel * 1.18
      : enemy.maneuver === 'high_yo_yo'
        ? spec.accel * 1.08
        : spec.accel * 0.85;
  const inducedDrag = turnDemand * turnDemand * 3.8;
  const parasiteDrag = spec.drag * enemy.speed * enemy.speed;
  const gravityComp = -9.81 * newFwd.y * 0.65;
  const netAccel = thrustTarget - parasiteDrag - inducedDrag + gravityComp;

  enemy.speed = clamp(enemy.speed + netAccel * dt, enemy.minSpeed, enemy.maxSpeed);

  // Velocity trails behind nose direction organically rather than snapping instantaneously
  const liftCohesion = 1 - Math.exp(-(enemy.archetype === 'guardian' || enemy.archetype === 'boss_archon' ? 2.4 : 4.2) * dt);
  const targetVx = newFwd.x * enemy.speed;
  const targetVy = newFwd.y * enemy.speed;
  const targetVz = newFwd.z * enemy.speed;
  enemy.velocity.x += (targetVx - enemy.velocity.x) * liftCohesion;
  enemy.velocity.y += (targetVy - enemy.velocity.y) * liftCohesion;
  enemy.velocity.z += (targetVz - enemy.velocity.z) * liftCohesion;

  enemy.position.x += enemy.velocity.x * dt;
  enemy.position.y = clamp(enemy.position.y + enemy.velocity.y * dt, 180, 1850);
  enemy.position.z += enemy.velocity.z * dt;

  // Approximate telemetry for HUD & testing
  const slip = vecDot(vecNormalize(enemy.velocity), newRight);
  enemy.aoaDeg = clamp((Math.acos(clamp(vecDot(vecNormalize(enemy.velocity), newFwd), -1, 1)) * 180) / Math.PI, 0, 28);
  enemy.gLoad = clamp(1 + (turnDemand * enemy.speed) / 9.81 * 0.16 + Math.abs(slip) * 1.4, 0.5, 9.0);

  // Telegraph & weapons firing logic
  const aimDot = vecDot(newFwd, toTarget);
  const canSeeTarget = enemy.isFriendly
    ? dist < 1450 && aimDot > 0.5 && options.wingmanCommand !== 'regroup'
    : enemy.hasAttackToken &&
      enemy.trackQuality > 0.2 &&
      dist < (enemy.archetype === 'lance' ? 1500 : 1250) &&
      aimDot > (enemy.archetype === 'boss_archon' || enemy.archetype === 'guardian' ? 0.35 : 0.7);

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

import {
  clamp,
  getAircraftForward,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  vecCross,
  vecDot,
  vecLength,
  vecNormalize,
} from './flight';
import type { AIState, EnemyArchetype, EnemyEntity, Vec3 } from './types';

export interface ArchetypeSpec {
  name: string;
  hp: number;
  shield: number;
  shieldFrontBonus: number;
  maxSpeed: number;
  minSpeed: number;
  turnRate: number;
  preferredRange: number;
  radius: number;
  scoreValue: number;
  fireCooldown: number;
  missileCooldown: number;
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
    maxSpeed: 158,
    minSpeed: 88,
    turnRate: 1.55,
    preferredRange: 420,
    radius: 10,
    scoreValue: 180,
    fireCooldown: 2.2,
    missileCooldown: 99,
    projectileDamage: 5,
    projectileSpeed: 310,
    projectileKind: 'enemy_bolt',
  },
  interceptor: {
    name: 'Kestrel Interceptor',
    hp: 75,
    shield: 25,
    shieldFrontBonus: 0,
    maxSpeed: 175,
    minSpeed: 98,
    turnRate: 1.75,
    preferredRange: 290,
    radius: 11,
    scoreValue: 260,
    fireCooldown: 1.35,
    missileCooldown: 14,
    projectileDamage: 8,
    projectileSpeed: 350,
    projectileKind: 'enemy_bolt',
  },
  lance: {
    name: 'Halberd Lance',
    hp: 95,
    shield: 45,
    shieldFrontBonus: 0,
    maxSpeed: 145,
    minSpeed: 76,
    turnRate: 1.15,
    preferredRange: 720,
    radius: 13,
    scoreValue: 340,
    fireCooldown: 2.8,
    missileCooldown: 12,
    projectileDamage: 16,
    projectileSpeed: 420,
    projectileKind: 'enemy_lance',
  },
  shielded: {
    name: 'Aegis Energy Fighter',
    hp: 130,
    shield: 110,
    shieldFrontBonus: 0.45,
    maxSpeed: 168,
    minSpeed: 92,
    turnRate: 1.5,
    preferredRange: 380,
    radius: 14,
    scoreValue: 480,
    fireCooldown: 1.65,
    missileCooldown: 11,
    projectileDamage: 10,
    projectileSpeed: 365,
    projectileKind: 'enemy_bolt',
  },
  phantom: {
    name: 'Mirage Phantom',
    hp: 105,
    shield: 65,
    shieldFrontBonus: 0.15,
    maxSpeed: 192,
    minSpeed: 108,
    turnRate: 2.05,
    preferredRange: 340,
    radius: 12,
    scoreValue: 560,
    fireCooldown: 1.9,
    missileCooldown: 10,
    projectileDamage: 12,
    projectileSpeed: 390,
    projectileKind: 'enemy_lance',
    supportsCloak: true,
  },
  guardian: {
    name: 'Bastion Guardian',
    hp: 340,
    shield: 180,
    shieldFrontBonus: 0.25,
    maxSpeed: 84,
    minSpeed: 42,
    turnRate: 0.52,
    preferredRange: 640,
    radius: 28,
    scoreValue: 950,
    fireCooldown: 1.85,
    missileCooldown: 9.5,
    projectileDamage: 13,
    projectileSpeed: 320,
    projectileKind: 'enemy_bolt',
  },
  boss_archon: {
    name: 'Archon-IX Dreadwing',
    hp: 1150,
    shield: 520,
    shieldFrontBonus: 0.35,
    maxSpeed: 118,
    minSpeed: 58,
    turnRate: 0.72,
    preferredRange: 580,
    radius: 44,
    scoreValue: 3500,
    fireCooldown: 1.15,
    missileCooldown: 8.0,
    projectileDamage: 16,
    projectileSpeed: 360,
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
  const hpScaled = Math.round(spec.hp * (isFriendly ? 1.4 : difficultyMult));
  const shieldScaled = Math.round(spec.shield * (isFriendly ? 1.2 : difficultyMult));
  const components =
    archetype === 'boss_archon'
      ? [
          {
            id: `${id}_gen_l`,
            label: 'Port Ion Generator',
            offset: { x: -34, y: 2, z: -4 },
            hp: Math.round(240 * difficultyMult),
            maxHp: Math.round(240 * difficultyMult),
            destroyed: false,
          },
          {
            id: `${id}_gen_r`,
            label: 'Starboard Ion Generator',
            offset: { x: 34, y: 2, z: -4 },
            hp: Math.round(240 * difficultyMult),
            maxHp: Math.round(240 * difficultyMult),
            destroyed: false,
          },
          {
            id: `${id}_core`,
            label: 'Dorsal Shield Relay',
            offset: { x: 0, y: 12, z: 8 },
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
              hp: Math.round(90 * difficultyMult),
              maxHp: Math.round(90 * difficultyMult),
              destroyed: false,
            },
            {
              id: `${id}_turret_r`,
              label: 'Starboard Defense Node',
              offset: { x: 18, y: 3, z: 0 },
              hp: Math.round(90 * difficultyMult),
              maxHp: Math.round(90 * difficultyMult),
              destroyed: false,
            },
          ]
        : [];

  return {
    id,
    callsign,
    archetype,
    position: { ...position },
    velocity: { x: 0, y: 0, z: spec.minSpeed },
    quaternion: { x: 0, y: 1, z: 0, w: 0 }, // initially facing south (+Z) toward player
    speed: (spec.minSpeed + spec.maxSpeed) * 0.5,
    hp: hpScaled,
    maxHp: hpScaled,
    shield: shieldScaled,
    maxShield: shieldScaled,
    shieldFrontBonus: spec.shieldFrontBonus,
    aiState: 'patrol',
    stateTimer: 1.5 + (seedOffset % 3) * 0.6,
    attackTimer: 0,
    telegraphTimer: 0,
    telegraphActive: false,
    fireCooldown: 1.2 + (seedOffset % 4) * 0.4,
    missileCooldown: spec.missileCooldown * (0.7 + (seedOffset % 3) * 0.2),
    cloakActive: false,
    cloakTimer: 0,
    cloakCooldown: 7.5 + (seedOffset % 4),
    hasAttackToken: false,
    targetId: isFriendly ? '' : 'player',
    orbitDir: seedOffset % 2 === 0 ? 1 : -1,
    orbitAngle: (seedOffset * 1.37) % (Math.PI * 2),
    preferredRange: spec.preferredRange,
    turnRate: spec.turnRate,
    maxSpeed: spec.maxSpeed,
    minSpeed: spec.minSpeed,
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
  telegraphStarted: boolean;
  bossPhaseChanged: boolean;
  cloakToggled: boolean;
}

/**
 * Transitions enemy AI state cleanly based on distance, health, archetype, and attack token availability.
 */
export function selectNextAIState(
  enemy: EnemyEntity,
  distToTarget: number,
  targetHpRatio: number
): AIState {
  const hpRatio = enemy.hp / Math.max(enemy.maxHp, 1);

  if (enemy.archetype === 'boss_archon') {
    if (distToTarget > 950) return 'approach';
    if (enemy.hasAttackToken && distToTarget < 1100) return 'attack';
    return 'regroup';
  }

  if (enemy.isFriendly) {
    if (distToTarget < 320) return 'evade';
    if (distToTarget < 950) return 'support';
    return 'approach';
  }

  // Retreat when heavily damaged (except boss/guardian)
  if (hpRatio < 0.24 && enemy.archetype !== 'guardian' && enemy.stateTimer <= 0) {
    return enemy.archetype === 'phantom' ? 'evade' : 'retreat';
  }

  if (distToTarget > 1950) {
    return 'patrol';
  }
  if (distToTarget > enemy.preferredRange * 1.85) {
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
 * Steps a single enemy or friendly wingman bounded by its turn rate and speed envelope.
 */
export function stepEnemyAI(
  enemy: EnemyEntity,
  targetPos: Vec3,
  targetVel: Vec3,
  allEnemies: readonly EnemyEntity[],
  dt: number,
  simTime: number
): AIDecision {
  const decision: AIDecision = {
    fireProjectile: false,
    fireMissile: false,
    telegraphStarted: false,
    bossPhaseChanged: false,
    cloakToggled: false,
  };

  if (enemy.koTimer > 0) {
    // Dying tumble animation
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
  enemy.fireCooldown = Math.max(0, enemy.fireCooldown - dt);
  enemy.missileCooldown = Math.max(0, enemy.missileCooldown - dt);

  // Boss phase management & shield regeneration based on surviving ion generators
  if (enemy.archetype === 'boss_archon') {
    const aliveGens = enemy.components.filter((c) => !c.destroyed).length;
    const hpRatio = enemy.hp / Math.max(enemy.maxHp, 1);
    const nextPhase: 1 | 2 | 3 =
      hpRatio < 0.34 || aliveGens === 0 ? 3 : hpRatio < 0.68 || aliveGens === 1 ? 2 : 1;
    if (nextPhase !== enemy.bossPhase) {
      enemy.bossPhase = nextPhase;
      decision.bossPhaseChanged = true;
      if (nextPhase === 2) enemy.shield = Math.min(enemy.maxShield, enemy.shield + 160);
      if (nextPhase === 3) enemy.shield = Math.min(enemy.maxShield, enemy.shield + 90);
    } else if (aliveGens > 0 && enemy.shield < enemy.maxShield) {
      enemy.shield = Math.min(enemy.maxShield, enemy.shield + aliveGens * 4.5 * dt);
    }
  } else if (enemy.maxShield > 0 && enemy.hitFlash <= 0 && enemy.shield < enemy.maxShield) {
    enemy.shield = Math.min(enemy.maxShield, enemy.shield + 3.2 * dt);
  }

  // Phantom camouflage cycle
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

  const dx = targetPos.x - enemy.position.x;
  const dy = targetPos.y - enemy.position.y;
  const dz = targetPos.z - enemy.position.z;
  const dist = Math.hypot(dx, dy, dz);

  if (enemy.stateTimer <= 0) {
    const nextState = selectNextAIState(enemy, dist, 1);
    if (nextState !== enemy.aiState) {
      enemy.aiState = nextState;
      if (nextState === 'evade' || nextState === 'regroup') {
        enemy.orbitDir *= -1;
      }
    }
    enemy.stateTimer = enemy.aiState === 'attack' ? 3.2 : enemy.aiState === 'evade' ? 2.4 : 1.8;
  }

  // Desired waypoint steering based on AI state and archetype
  let goal: Vec3;
  const leadTime = clamp(dist / 420, 0.1, 1.4);
  const predictedTarget: Vec3 = {
    x: targetPos.x + targetVel.x * leadTime * 0.45,
    y: targetPos.y + targetVel.y * leadTime * 0.35,
    z: targetPos.z + targetVel.z * leadTime * 0.45,
  };

  if (enemy.aiState === 'patrol' || enemy.aiState === 'detect') {
    enemy.orbitAngle += 0.22 * enemy.orbitDir * dt;
    goal = {
      x: targetPos.x + Math.cos(enemy.orbitAngle) * enemy.preferredRange * 1.4,
      y: clamp(targetPos.y + Math.sin(simTime * 0.5 + enemy.orbitAngle) * 120, 260, 1400),
      z: targetPos.z + Math.sin(enemy.orbitAngle) * enemy.preferredRange * 1.4,
    };
  } else if (enemy.aiState === 'evade') {
    const away = vecNormalize({ x: -dx, y: 0, z: -dz });
    const lateral = { x: -away.z * enemy.orbitDir, y: 0, z: away.x * enemy.orbitDir };
    goal = {
      x: enemy.position.x + (away.x * 0.65 + lateral.x * 0.75) * 420,
      y: clamp(enemy.position.y + Math.sin(simTime * 1.4 + enemy.orbitAngle) * 140, 240, 1550),
      z: enemy.position.z + (away.z * 0.65 + lateral.z * 0.75) * 420,
    };
  } else if (enemy.aiState === 'retreat') {
    const away = vecNormalize({ x: -dx, y: 0.22, z: -dz });
    goal = {
      x: enemy.position.x + away.x * 900,
      y: clamp(enemy.position.y + 180, 320, 1650),
      z: enemy.position.z + away.z * 900,
    };
  } else if (enemy.aiState === 'regroup' || enemy.aiState === 'support') {
    enemy.orbitAngle += (enemy.archetype === 'lance' ? 0.35 : 0.52) * enemy.orbitDir * dt;
    const radius = enemy.preferredRange * (enemy.archetype === 'lance' ? 1.15 : 0.92);
    goal = {
      x: targetPos.x + Math.cos(enemy.orbitAngle) * radius,
      y: clamp(targetPos.y + Math.sin(simTime * 0.6 + enemy.orbitAngle) * 95 + (enemy.archetype === 'guardian' ? 40 : 0), 260, 1500),
      z: targetPos.z + Math.sin(enemy.orbitAngle) * radius,
    };
  } else {
    // 'approach' or 'attack': curved pursuit offset so enemies never fly head-on straight into camera
    const sideOffset = enemy.archetype === 'interceptor' ? 55 : enemy.archetype === 'boss_archon' ? 220 : 125;
    const rightDir = vecNormalize(vecCross({ x: dx, y: 0, z: dz }, { x: 0, y: 1, z: 0 }));
    goal = {
      x: predictedTarget.x + rightDir.x * sideOffset * enemy.orbitDir,
      y: clamp(predictedTarget.y + (enemy.archetype === 'lance' ? 45 : 0), 220, 1650),
      z: predictedTarget.z + rightDir.z * sideOffset * enemy.orbitDir,
    };
  }

  // Soft separation from neighbors so formations stay readable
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
    const minSep = enemy.radius + other.radius + 75;
    if (od > 0.1 && od < minSep) {
      const push = (minSep - od) / minSep;
      sepX += (ox / od) * push * 180;
      sepY += (oy / od) * push * 60;
      sepZ += (oz / od) * push * 180;
    }
  }
  goal.x += sepX;
  goal.y = clamp(goal.y + sepY, 200, 1750);
  goal.z += sepZ;

  // Turn quaternion toward goal within turn-rate limit
  const fwd = getAircraftForward(enemy.quaternion);
  const desiredDir = vecNormalize({
    x: goal.x - enemy.position.x,
    y: goal.y - enemy.position.y,
    z: goal.z - enemy.position.z,
  });
  const dot = clamp(vecDot(fwd, desiredDir), -1, 1);
  const angle = Math.acos(dot);
  if (angle > 0.002) {
    const axisRaw = vecCross(fwd, desiredDir);
    const axisLen = vecLength(axisRaw);
    if (axisLen > 1e-4) {
      const axis = { x: axisRaw.x / axisLen, y: axisRaw.y / axisLen, z: axisRaw.z / axisLen };
      const phaseTurnBoost = enemy.archetype === 'boss_archon' && enemy.bossPhase === 3 ? 1.25 : 1.0;
      const turn = Math.min(angle, enemy.turnRate * phaseTurnBoost * dt);
      enemy.quaternion = quatNormalize(quatMultiply(quatFromAxisAngle(axis, turn), enemy.quaternion));
    }
  }

  // Speed modulation based on AI state
  const targetSpeed =
    enemy.aiState === 'evade' || enemy.aiState === 'retreat'
      ? enemy.maxSpeed
      : enemy.aiState === 'approach'
        ? enemy.maxSpeed * 0.92
        : enemy.minSpeed + (enemy.maxSpeed - enemy.minSpeed) * 0.55;
  enemy.speed += (targetSpeed - enemy.speed) * (1 - Math.exp(-2.2 * dt));

  const newFwd = getAircraftForward(enemy.quaternion);
  enemy.velocity.x = newFwd.x * enemy.speed;
  enemy.velocity.y = newFwd.y * enemy.speed;
  enemy.velocity.z = newFwd.z * enemy.speed;
  enemy.position.x += enemy.velocity.x * dt;
  enemy.position.y = clamp(enemy.position.y + enemy.velocity.y * dt, 180, 1850);
  enemy.position.z += enemy.velocity.z * dt;

  // Telegraph & weapons firing logic
  const spec = ENEMY_SPECS[enemy.archetype];
  const toTargetDir = vecNormalize({ x: dx, y: dy, z: dz });
  const aimDot = vecDot(newFwd, toTargetDir);
  const canSeeTarget = enemy.isFriendly
    ? dist < 1300 && aimDot > 0.55
    : enemy.hasAttackToken && dist < (enemy.archetype === 'lance' ? 1450 : 1200) && aimDot > (enemy.archetype === 'boss_archon' || enemy.archetype === 'guardian' ? 0.35 : 0.72);

  if (enemy.telegraphActive) {
    enemy.telegraphTimer -= dt;
    if (enemy.telegraphTimer <= 0) {
      enemy.telegraphActive = false;
      decision.fireProjectile = true;
      const phaseRate = enemy.archetype === 'boss_archon' ? (enemy.bossPhase === 3 ? 0.65 : enemy.bossPhase === 2 ? 0.82 : 1.0) : 1.0;
      enemy.fireCooldown = spec.fireCooldown * phaseRate;
    }
  } else if (canSeeTarget && enemy.fireCooldown <= 0 && !enemy.cloakActive) {
    // Lance, Guardian, Boss, and Missiles telegraph clearly before firing
    if (enemy.archetype === 'lance' || enemy.archetype === 'boss_archon' || enemy.archetype === 'guardian') {
      enemy.telegraphActive = true;
      enemy.telegraphTimer = enemy.archetype === 'lance' ? 0.65 : 0.52;
      decision.telegraphStarted = true;
    } else {
      decision.fireProjectile = true;
      enemy.fireCooldown = spec.fireCooldown;
    }
  }

  if (
    !enemy.isFriendly &&
    enemy.hasAttackToken &&
    enemy.missileCooldown <= 0 &&
    !enemy.cloakActive &&
    dist > 280 &&
    dist < 1350 &&
    aimDot > 0.65 &&
    spec.missileCooldown < 50
  ) {
    decision.fireMissile = true;
    enemy.missileCooldown = spec.missileCooldown * (enemy.archetype === 'boss_archon' && enemy.bossPhase === 3 ? 0.7 : 1.0);
  }

  return decision;
}

/**
 * Limits simultaneous aggressive attackers so dogfights stay readable and fair.
 */
export function assignAttackTokens(enemies: EnemyEntity[], maxTokens: number): void {
  const candidates = enemies.filter((e) => !e.isFriendly && e.koTimer <= 0 && e.hp > 0);
  // Boss & guardians always get priority token
  candidates.sort((a, b) => {
    const prio = (e: EnemyEntity) => (e.archetype === 'boss_archon' ? 3 : e.archetype === 'guardian' ? 2 : e.archetype === 'lance' ? 1.5 : 1);
    const diff = prio(b) - prio(a);
    if (diff !== 0) return diff;
    return a.fireCooldown - b.fireCooldown;
  });

  let used = 0;
  for (let i = 0; i < candidates.length; i++) {
    if (used < maxTokens) {
      candidates[i].hasAttackToken = true;
      used++;
    } else {
      candidates[i].hasAttackToken = false;
    }
  }
}

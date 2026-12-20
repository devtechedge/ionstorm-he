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
import type { FlareEntity, MissileEntity, Vec3, WeaponState } from './types';

export const WEAPON_SPECS = {
  cannon: {
    fireRateSec: 0.085,
    muzzleSpeed: 640,
    damage: 14,
    shieldMultiplier: 0.85,
    heatPerShot: 0.026,
    coolRate: 0.24,
    overheatCoolRate: 0.19,
    maxLife: 2.0,
    radius: 2.4,
    spreadRad: 0.006,
  },
  ion: {
    cooldownSec: 4.5,
    chargePerSec: 0.34,
    speed: 520,
    damage: 48,
    shieldMultiplier: 2.25,
    maxLife: 2.4,
    radius: 6.5,
  },
  missile: {
    maxSpeed: 425,
    turnRate: 2.45, // rad/s
    damage: 78,
    seekerRange: 1650,
    seekerConeCos: Math.cos((24 * Math.PI) / 180),
    lockTimeSec: 1.05,
    cooldownSec: 0.85,
    reloadSec: 9.5,
    maxLife: 6.2,
    proximityRadius: 15,
    flareSpoofRange: 155,
  },
  flare: {
    cooldownSec: 1.8,
    reloadSec: 11.0,
    maxLife: 4.2,
    heatSignature: 1.0,
  },
  shieldBurst: {
    cooldownSec: 16.0,
    durationSec: 3.5,
    instantRestore: 38,
    regenPerSec: 18,
  },
} as const;

export function createInitialWeaponState(maxMissiles = 8, maxFlares = 6): WeaponState {
  return {
    cannonHeat: 0,
    cannonOverheated: false,
    cannonCooldown: 0,
    missileCount: maxMissiles,
    maxMissiles,
    missileReloadTimer: 0,
    missileCooldown: 0,
    ionCharge: 1.0,
    ionCooldown: 0,
    flareCount: maxFlares,
    maxFlares,
    flareCooldown: 0,
    flareReloadTimer: 0,
    shieldBurstCooldown: 0,
    shieldBurstActiveTimer: 0,
    lockTargetId: null,
    lockProgress: 0,
    lockStatus: 'none',
  };
}

/**
 * Computes intercept lead point for a moving target given projectile speed.
 * Returns null if no positive intercept time exists within maxTime.
 */
export function computeLeadPoint(
  shooterPos: Vec3,
  targetPos: Vec3,
  targetVel: Vec3,
  projectileSpeed: number,
  maxTime = 3.0
): Vec3 {
  const rx = targetPos.x - shooterPos.x;
  const ry = targetPos.y - shooterPos.y;
  const rz = targetPos.z - shooterPos.z;
  const dist = Math.hypot(rx, ry, rz);
  if (dist < 1 || projectileSpeed < 1) {
    return { ...targetPos };
  }

  // Quadratic: (v·v - s^2)t^2 + 2(r·v)t + (r·r) = 0
  const a = vecDot(targetVel, targetVel) - projectileSpeed * projectileSpeed;
  const b = 2 * (rx * targetVel.x + ry * targetVel.y + rz * targetVel.z);
  const c = rx * rx + ry * ry + rz * rz;

  let t = dist / projectileSpeed;
  if (Math.abs(a) < 1e-4) {
    if (Math.abs(b) > 1e-4) {
      const linearT = -c / b;
      if (linearT > 0) t = linearT;
    }
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t1 = (-b - sqrtD) / (2 * a);
      const t2 = (-b + sqrtD) / (2 * a);
      const positive = [t1, t2].filter((val) => val > 0.01);
      if (positive.length > 0) {
        t = Math.min(...positive);
      }
    }
  }

  t = clamp(t, 0, maxTime);
  return {
    x: targetPos.x + targetVel.x * t,
    y: targetPos.y + targetVel.y * t,
    z: targetPos.z + targetVel.z * t,
  };
}

export function updateWeaponCooldowns(
  state: WeaponState,
  dt: number,
  cannonHeatCapMultiplier = 1.0
): void {
  const coolRate = (state.cannonOverheated ? WEAPON_SPECS.cannon.overheatCoolRate : WEAPON_SPECS.cannon.coolRate) / cannonHeatCapMultiplier;
  state.cannonHeat = Math.max(0, state.cannonHeat - coolRate * dt);
  if (state.cannonOverheated && state.cannonHeat <= 0.18) {
    state.cannonOverheated = false;
  }

  state.cannonCooldown = Math.max(0, state.cannonCooldown - dt);
  state.missileCooldown = Math.max(0, state.missileCooldown - dt);
  state.ionCooldown = Math.max(0, state.ionCooldown - dt);
  state.flareCooldown = Math.max(0, state.flareCooldown - dt);
  state.shieldBurstCooldown = Math.max(0, state.shieldBurstCooldown - dt);
  state.shieldBurstActiveTimer = Math.max(0, state.shieldBurstActiveTimer - dt);

  if (state.ionCharge < 1) {
    state.ionCharge = Math.min(1, state.ionCharge + WEAPON_SPECS.ion.chargePerSec * dt);
  }

  if (state.missileCount < state.maxMissiles) {
    state.missileReloadTimer += dt;
    if (state.missileReloadTimer >= WEAPON_SPECS.missile.reloadSec) {
      state.missileReloadTimer = 0;
      state.missileCount += 1;
    }
  } else {
    state.missileReloadTimer = 0;
  }

  if (state.flareCount < state.maxFlares) {
    state.flareReloadTimer += dt;
    if (state.flareReloadTimer >= WEAPON_SPECS.flare.reloadSec) {
      state.flareReloadTimer = 0;
      state.flareCount += 1;
    }
  } else {
    state.flareReloadTimer = 0;
  }
}

export function updateMissileLock(
  state: WeaponState,
  shooterPos: Vec3,
  shooterFwd: Vec3,
  targetId: string | null,
  targetPos: Vec3 | null,
  targetCloaked: boolean,
  dt: number,
  lockSpeedMultiplier = 1.0
): void {
  if (!targetId || !targetPos || targetCloaked) {
    if (state.lockProgress > 0.25) {
      state.lockStatus = 'lost';
    } else {
      state.lockStatus = 'none';
    }
    state.lockProgress = Math.max(0, state.lockProgress - dt * 1.4);
    state.lockTargetId = state.lockProgress > 0 ? targetId : null;
    return;
  }

  if (state.lockTargetId !== targetId) {
    state.lockTargetId = targetId;
    state.lockProgress = 0;
    state.lockStatus = 'acquiring';
  }

  const dx = targetPos.x - shooterPos.x;
  const dy = targetPos.y - shooterPos.y;
  const dz = targetPos.z - shooterPos.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > WEAPON_SPECS.missile.seekerRange || dist < 15) {
    state.lockProgress = Math.max(0, state.lockProgress - dt * 1.1);
    state.lockStatus = state.lockProgress > 0 ? 'lost' : 'none';
    return;
  }

  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  const cosAngle = vecDot(shooterFwd, dir);
  if (cosAngle >= WEAPON_SPECS.missile.seekerConeCos) {
    const rate = (1 / WEAPON_SPECS.missile.lockTimeSec) * lockSpeedMultiplier;
    state.lockProgress = Math.min(1, state.lockProgress + rate * dt);
    state.lockStatus = state.lockProgress >= 1 ? 'locked' : 'acquiring';
  } else {
    state.lockProgress = Math.max(0, state.lockProgress - dt * 1.25);
    state.lockStatus = state.lockProgress > 0.1 ? 'lost' : 'none';
  }
}

/**
 * Steers a guided missile with turn-rate limits, seeker FOV loss, and flare spoofing.
 */
export function stepMissileGuidance(
  missile: MissileEntity,
  targetPos: Vec3 | null,
  targetVel: Vec3 | null,
  flares: readonly FlareEntity[],
  dt: number
): void {
  const safeDt = clamp(dt, 0.0001, 0.05);
  missile.life += safeDt;

  // Check if opposing flare decoys within seeker range spoof the missile
  if (missile.spoofedByFlareId === null && missile.targetId) {
    for (let i = 0; i < flares.length; i++) {
      const fl = flares[i];
      if (!fl.active || fl.friendly === missile.friendly) continue;
      const dist = Math.hypot(
        fl.position.x - missile.position.x,
        fl.position.y - missile.position.y,
        fl.position.z - missile.position.z
      );
      if (dist < WEAPON_SPECS.missile.flareSpoofRange) {
        const fwd = getAircraftForward(missile.quaternion);
        const dirToFlare = vecNormalize({
          x: fl.position.x - missile.position.x,
          y: fl.position.y - missile.position.y,
          z: fl.position.z - missile.position.z,
        });
        if (vecDot(fwd, dirToFlare) > 0.25) {
          missile.spoofedByFlareId = fl.id;
          missile.targetId = null;
          break;
        }
      }
    }
  }

  let steerTarget: Vec3 | null = null;
  if (missile.spoofedByFlareId !== null) {
    const decoy = flares.find((f) => f.active && f.id === missile.spoofedByFlareId);
    if (decoy) {
      steerTarget = decoy.position;
    }
  } else if (targetPos) {
    const lead = targetVel
      ? computeLeadPoint(missile.position, targetPos, targetVel, missile.speed, 1.8)
      : targetPos;
    const toTarget = vecNormalize({
      x: lead.x - missile.position.x,
      y: lead.y - missile.position.y,
      z: lead.z - missile.position.z,
    });
    const fwd = getAircraftForward(missile.quaternion);
    if (vecDot(fwd, toTarget) >= missile.seekerFovCos) {
      steerTarget = lead;
    } else {
      // Seeker lost lock!
      missile.targetId = null;
    }
  }

  if (steerTarget) {
    const fwd = getAircraftForward(missile.quaternion);
    const desired = vecNormalize({
      x: steerTarget.x - missile.position.x,
      y: steerTarget.y - missile.position.y,
      z: steerTarget.z - missile.position.z,
    });
    const dot = clamp(vecDot(fwd, desired), -1, 1);
    const angle = Math.acos(dot);
    if (angle > 0.002) {
      const axisRaw = vecCross(fwd, desired);
      const axisLen = vecLength(axisRaw);
      if (axisLen > 1e-5) {
        const axis = { x: axisRaw.x / axisLen, y: axisRaw.y / axisLen, z: axisRaw.z / axisLen };
        const turnAngle = Math.min(angle, missile.turnRate * safeDt);
        const turnQ = quatFromAxisAngle(axis, turnAngle);
        missile.quaternion = quatNormalize(quatMultiply(turnQ, missile.quaternion));
      }
    }
  }

  // Accelerate toward max speed
  missile.speed = Math.min(missile.maxSpeed, missile.speed + 190 * safeDt);
  const newFwd = getAircraftForward(missile.quaternion);
  missile.velocity.x = newFwd.x * missile.speed;
  missile.velocity.y = newFwd.y * missile.speed;
  missile.velocity.z = newFwd.z * missile.speed;
  missile.position.x += missile.velocity.x * safeDt;
  missile.position.y += missile.velocity.y * safeDt;
  missile.position.z += missile.velocity.z * safeDt;
}

/**
 * Closest point distance squared between segment [a, b] and point p.
 * Used for swept projectile collision tests so fast shots never tunnel.
 */
export function segmentPointDistanceSq(a: Vec3, b: Vec3, p: Vec3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (abLenSq > 1e-6) {
    t = clamp((apx * abx + apy * aby + apz * abz) / abLenSq, 0, 1);
  }
  const cx = a.x + abx * t - p.x;
  const cy = a.y + aby * t - p.y;
  const cz = a.z + abz * t - p.z;
  return cx * cx + cy * cy + cz * cz;
}

/**
 * Directional shield damage calculation: hitting front arc of a shielded craft absorbs extra energy.
 */
export function applyDirectionalDamage(
  target: {
    hp: number;
    shield: number;
    shieldFrontBonus: number;
    position: Vec3;
    forward: Vec3;
  },
  incomingPos: Vec3,
  rawDamage: number,
  shieldMultiplier = 1.0
): { hpDamage: number; shieldDamage: number; absorbedByFrontArc: boolean } {
  const toAttacker = vecNormalize({
    x: incomingPos.x - target.position.x,
    y: incomingPos.y - target.position.y,
    z: incomingPos.z - target.position.z,
  });
  const frontDot = vecDot(target.forward, toAttacker);
  const absorbedByFrontArc = target.shield > 0 && target.shieldFrontBonus > 0 && frontDot > 0.35;
  const arcReduction = absorbedByFrontArc ? 1 - target.shieldFrontBonus : 1;

  let remaining = rawDamage * arcReduction;
  let shieldDamage = 0;
  let hpDamage = 0;

  if (target.shield > 0) {
    const effectiveShieldHit = remaining * shieldMultiplier;
    if (effectiveShieldHit <= target.shield) {
      shieldDamage = effectiveShieldHit;
      target.shield -= effectiveShieldHit;
      remaining = 0;
    } else {
      shieldDamage = target.shield;
      const consumedFrac = target.shield / Math.max(effectiveShieldHit, 1e-4);
      target.shield = 0;
      remaining = remaining * (1 - consumedFrac);
    }
  }

  if (remaining > 0) {
    hpDamage = Math.min(target.hp, remaining);
    target.hp = Math.max(0, target.hp - remaining);
  }

  return { hpDamage, shieldDamage, absorbedByFrontArc };
}

import {
  clamp,
  getAircraftForward,
  inverseRotateVecByQuat,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  vecCross,
  vecDot,
  vecLength,
  vecNormalize,
} from './flight';
import { applyDirectionalDamage, segmentPointDistanceSq } from './collision';
import type { FlareEntity, MissileEntity, Quat, RwrThreat, Vec3, WeaponState } from './types';

export { applyDirectionalDamage, segmentPointDistanceSq };

export const WEAPON_SPECS = {
  cannon: {
    fireRateSec: 0.082,
    muzzleSpeed: 655,
    damage: 14,
    shieldMultiplier: 0.85,
    heatPerShot: 0.025,
    coolRate: 0.25,
    overheatCoolRate: 0.19,
    maxLife: 2.0,
    radius: 2.4,
    spreadRad: 0.0085,
  },
  ion: {
    cooldownSec: 4.5,
    chargePerSec: 0.34,
    speed: 525,
    damage: 52,
    shieldMultiplier: 2.35,
    maxLife: 2.4,
    radius: 6.8,
  },
  missile: {
    maxSpeed: 440,
    boostAccel: 260,
    sustainAccel: 95,
    boostDurationSec: 1.6,
    turnRate: 2.55, // rad/s
    navConstant: 3.4, // proportional navigation gain N
    damage: 82,
    seekerRange: 1700,
    seekerConeCos: Math.cos((24 * Math.PI) / 180),
    lockTimeSec: 1.0,
    cooldownSec: 0.8,
    reloadSec: 9.2,
    maxLife: 6.4,
    proximityRadius: 15,
    flareSpoofRange: 175,
  },
  flare: {
    cooldownSec: 1.6,
    reloadSec: 10.5,
    maxLife: 4.4,
    heatSignature: 1.0,
  },
  shieldBurst: {
    cooldownSec: 15.5,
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

/**
 * Computes relative bearing (0=ahead, 90=right, 180=astern, 270=left) for RWR display.
 */
export function computeRwrBearingDeg(listenerPos: Vec3, listenerQuat: Quat, threatPos: Vec3): number {
  const rel = inverseRotateVecByQuat(
    {
      x: threatPos.x - listenerPos.x,
      y: threatPos.y - listenerPos.y,
      z: threatPos.z - listenerPos.z,
    },
    listenerQuat
  );
  // In local frame: -Z is forward (0 deg), +X is right (90 deg)
  const rad = Math.atan2(rel.x, -rel.z);
  return (((rad * 180) / Math.PI) % 360 + 360) % 360;
}

export function buildRwrThreats(
  playerPos: Vec3,
  playerQuat: Quat,
  missiles: readonly MissileEntity[],
  telegraphingSources: ReadonlyArray<{ id: string; position: Vec3; kind: 'lock' | 'lance'; severity: number }>
): RwrThreat[] {
  const threats: RwrThreat[] = [];
  for (let i = 0; i < missiles.length; i++) {
    const m = missiles[i];
    if (!m.active || m.friendly || m.targetId !== 'player') continue;
    const dist = Math.hypot(m.position.x - playerPos.x, m.position.y - playerPos.y, m.position.z - playerPos.z);
    threats.push({
      id: `rwr_m_${m.id}`,
      angleDeg: computeRwrBearingDeg(playerPos, playerQuat, m.position),
      kind: 'missile',
      severity: clamp(1 - dist / 1400, 0.35, 1),
    });
  }
  for (let i = 0; i < telegraphingSources.length; i++) {
    const s = telegraphingSources[i];
    threats.push({
      id: `rwr_s_${s.id}`,
      angleDeg: computeRwrBearingDeg(playerPos, playerQuat, s.position),
      kind: s.kind,
      severity: s.severity,
    });
  }
  return threats;
}

export function updateWeaponCooldowns(
  state: WeaponState,
  dt: number,
  cannonHeatCapMultiplier = 1.0,
  ionInterference = 0
): void {
  const coolRate =
    (state.cannonOverheated ? WEAPON_SPECS.cannon.overheatCoolRate : WEAPON_SPECS.cannon.coolRate) /
    cannonHeatCapMultiplier;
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

  // Ion storms slow capacitor charge slightly
  if (state.ionCharge < 1) {
    const chargeScale = clamp(1 - ionInterference * 0.45, 0.45, 1);
    state.ionCharge = Math.min(1, state.ionCharge + WEAPON_SPECS.ion.chargePerSec * chargeScale * dt);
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

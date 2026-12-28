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
    radius: 3.0,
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
    lockTimeSec: 0.85,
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
 * Intercept time for an enemy gunner: solves the quadratic intercept for the target's current
 * velocity (a crossing target needs far more lead than the flat distance / speed estimate:
 * t = d / sqrt(c^2 - v^2)), clamps it and scales it by sensor track quality.
 */
export function computeGunInterceptTime(
  shooterPos: Vec3,
  targetPos: Vec3,
  targetVel: Vec3,
  projectileSpeed: number,
  trackQuality: number,
  maxLeadSec = 3.2
): number {
  const lead = computeLeadPoint(shooterPos, targetPos, targetVel, projectileSpeed, maxLeadSec);
  const d = Math.hypot(lead.x - shooterPos.x, lead.y - shooterPos.y, lead.z - shooterPos.z);
  const timeOfFlight = clamp(d / Math.max(projectileSpeed, 1), 0, maxLeadSec);
  const quality = clamp(trackQuality, 0, 1);
  return timeOfFlight * (0.6 + 0.4 * quality);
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

export function updateMissileLock(
  state: WeaponState,
  shooterPos: Vec3,
  shooterFwd: Vec3,
  targetId: string | null,
  targetPos: Vec3 | null,
  targetCloaked: boolean,
  dt: number,
  lockSpeedMultiplier = 1.0,
  ionInterference = 0
): void {
  if (!targetId || !targetPos || targetCloaked) {
    state.lockStatus = state.lockProgress > 0.25 ? 'lost' : 'none';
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
  const effectiveRange = WEAPON_SPECS.missile.seekerRange * (1 - ionInterference * 0.28);
  if (dist > effectiveRange || dist < 15) {
    state.lockProgress = Math.max(0, state.lockProgress - dt * 1.15);
    state.lockStatus = state.lockProgress > 0 ? 'lost' : 'none';
    return;
  }

  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  const cosAngle = vecDot(shooterFwd, dir);
  if (cosAngle >= WEAPON_SPECS.missile.seekerConeCos) {
    const interferencePenalty = clamp(1 - ionInterference * 0.52, 0.38, 1);
    const rate = (1 / WEAPON_SPECS.missile.lockTimeSec) * lockSpeedMultiplier * interferencePenalty;
    state.lockProgress = Math.min(1, state.lockProgress + rate * dt);
    state.lockStatus = state.lockProgress >= 1 ? 'locked' : 'acquiring';
  } else {
    state.lockProgress = Math.max(0, state.lockProgress - dt * 1.25);
    state.lockStatus = state.lockProgress > 0.1 ? 'lost' : 'none';
  }
}

/**
 * Evaluates probabilistic flare decoy spoofing using flare heat signature,
 * aspect angle to seeker, and distance. Ensures flares are meaningful without
 * unconditionally guaranteeing defeat of every missile.
 */
export function evaluateFlareSpoofProbability(
  missilePos: Vec3,
  missileFwd: Vec3,
  flare: FlareEntity
): number {
  const dist = Math.hypot(
    flare.position.x - missilePos.x,
    flare.position.y - missilePos.y,
    flare.position.z - missilePos.z
  );
  if (dist > WEAPON_SPECS.missile.flareSpoofRange) return 0;
  const dirToFlare = vecNormalize({
    x: flare.position.x - missilePos.x,
    y: flare.position.y - missilePos.y,
    z: flare.position.z - missilePos.z,
  });
  const aspect = vecDot(missileFwd, dirToFlare);
  if (aspect < 0.2) return 0;
  const distFactor = clamp(1 - dist / WEAPON_SPECS.missile.flareSpoofRange, 0, 1);
  const heatFactor = clamp(flare.heatSignature * (1 - (flare.life / Math.max(flare.maxLife, 0.1)) * 0.55), 0.2, 1);
  return clamp(0.18 + 0.62 * distFactor * heatFactor * clamp(aspect, 0.2, 1), 0, 0.88);
}

/**
 * Steers a guided missile using True Proportional Navigation (Pro-Nav) against the target's
 * line-of-sight rotation rate, with boost/sustain/coast phases, gimbal FOV loss, and
 * deterministic flare spoofing probability.
 */
export function stepMissileGuidance(
  missile: MissileEntity,
  targetPos: Vec3 | null,
  targetVel: Vec3 | null,
  flares: readonly FlareEntity[],
  dt: number,
  rng: () => number = () => 0.15
): void {
  const safeDt = clamp(dt, 0.0001, 0.05);
  missile.prevPosition.x = missile.position.x;
  missile.prevPosition.y = missile.position.y;
  missile.prevPosition.z = missile.position.z;
  missile.prevQuaternion.x = missile.quaternion.x;
  missile.prevQuaternion.y = missile.quaternion.y;
  missile.prevQuaternion.z = missile.quaternion.z;
  missile.prevQuaternion.w = missile.quaternion.w;
  missile.life += safeDt;

  const fwd = getAircraftForward(missile.quaternion);

  // Probabilistic flare decoy check (each flare rolled once per missile)
  if (missile.spoofedByFlareId === null && missile.targetId) {
    for (let i = 0; i < flares.length; i++) {
      const fl = flares[i];
      if (!fl.active || fl.friendly === missile.friendly) continue;
      if (missile.checkedFlareIds.includes(fl.id)) continue;
      const prob = evaluateFlareSpoofProbability(missile.position, fwd, fl);
      if (prob > 0) {
        missile.checkedFlareIds.push(fl.id);
        if (rng() < prob) {
          missile.spoofedByFlareId = fl.id;
          missile.targetId = null;
          missile.prevLosDir = null;
          break;
        }
      }
    }
  }

  let desiredDir: Vec3 | null = null;
  if (missile.spoofedByFlareId !== null) {
    const decoy = flares.find((f) => f.active && f.id === missile.spoofedByFlareId);
    if (decoy) {
      desiredDir = vecNormalize({
        x: decoy.position.x - missile.position.x,
        y: decoy.position.y - missile.position.y,
        z: decoy.position.z - missile.position.z,
      });
    }
  } else if (targetPos) {
    const relPos: Vec3 = {
      x: targetPos.x - missile.position.x,
      y: targetPos.y - missile.position.y,
      z: targetPos.z - missile.position.z,
    };
    const dist = vecLength(relPos);
    if (dist > missile.seekerRange) {
      missile.targetId = null;
      missile.missed = true;
    } else {
      const losDir = vecNormalize(relPos);
      const inCone = vecDot(fwd, losDir) >= missile.seekerFovCos;
      if (!inCone) {
        // Seeker gimbal limit exceeded - target evaded!
        missile.targetId = null;
        missile.missed = true;
        missile.prevLosDir = null;
      } else {
        // True Proportional Navigation: steer along LOS + N * (LOS rotation rate x closing speed)
        const baseLead = targetVel
          ? computeLeadPoint(missile.position, targetPos, targetVel, missile.speed, 1.4)
          : targetPos;
        const leadDir = vecNormalize({
          x: baseLead.x - missile.position.x,
          y: baseLead.y - missile.position.y,
          z: baseLead.z - missile.position.z,
        });

        if (missile.prevLosDir) {
          const dLosX = (losDir.x - missile.prevLosDir.x) / safeDt;
          const dLosY = (losDir.y - missile.prevLosDir.y) / safeDt;
          const dLosZ = (losDir.z - missile.prevLosDir.z) / safeDt;
          const navBias = missile.navConstant * 0.24;
          desiredDir = vecNormalize({
            x: leadDir.x + dLosX * navBias,
            y: leadDir.y + dLosY * navBias,
            z: leadDir.z + dLosZ * navBias,
          });
        } else {
          desiredDir = leadDir;
        }
        missile.prevLosDir = losDir;
      }
    }
  }

  if (desiredDir) {
    const dot = clamp(vecDot(fwd, desiredDir), -1, 1);
    const angle = Math.acos(dot);
    if (angle > 0.002) {
      const axisRaw = vecCross(fwd, desiredDir);
      const axisLen = vecLength(axisRaw);
      if (axisLen > 1e-5) {
        const axis = { x: axisRaw.x / axisLen, y: axisRaw.y / axisLen, z: axisRaw.z / axisLen };
        // Early launch slightly lower turn authority while clearing rail
        const railFactor = clamp(0.45 + missile.life * 2.2, 0.45, 1.0);
        const turnAngle = Math.min(angle, missile.turnRate * railFactor * safeDt);
        const turnQ = quatFromAxisAngle(axis, turnAngle);
        missile.quaternion = quatNormalize(quatMultiply(turnQ, missile.quaternion));
      }
    }
  }

  // Boost / sustain / coast thrust profile
  if (missile.life < missile.boostTime) {
    missile.speed = Math.min(missile.maxSpeed, missile.speed + WEAPON_SPECS.missile.boostAccel * safeDt);
  } else if (missile.life < missile.maxLife * 0.68) {
    missile.speed = Math.min(missile.maxSpeed, missile.speed + WEAPON_SPECS.missile.sustainAccel * safeDt);
  } else {
    // Aerodynamic coast decay
    missile.speed = Math.max(120, missile.speed - 38 * safeDt);
  }

  const newFwd = getAircraftForward(missile.quaternion);
  missile.velocity.x = newFwd.x * missile.speed;
  missile.velocity.y = newFwd.y * missile.speed;
  missile.velocity.z = newFwd.z * missile.speed;
  missile.position.x += missile.velocity.x * safeDt;
  missile.position.y += missile.velocity.y * safeDt;
  missile.position.z += missile.velocity.z * safeDt;
}

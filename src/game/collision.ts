import { clamp, inverseRotateVecByQuat, rotateVecByQuat, vecDot, vecNormalize } from './flight';
import type { EnemyComponent, EnemyEntity, Quat, StructureEntity, Vec3 } from './types';

/**
 * Closest distance squared between line segment [a, b] and point p.
 * Used for swept projectile collision tests so fast rounds never tunnel.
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
 * Transforms an entity-local component offset into world coordinates using the entity's quaternion.
 */
export function getComponentWorldPosition(entityPos: Vec3, entityQuat: Quat, offset: Vec3): Vec3 {
  const rotated = rotateVecByQuat(offset, entityQuat);
  return {
    x: entityPos.x + rotated.x,
    y: entityPos.y + rotated.y,
    z: entityPos.z + rotated.z,
  };
}

/**
 * Slab-intersection test for a swept segment [localA, localB] against an axis-aligned box
 * centered at `center` with half-sizes `halfExtents` expanded by `radius` (Minkowski sum).
 * Returns normalized hit fraction t in [0, 1], or null if no intersection.
 */
export function intersectSegmentAABB(
  localA: Vec3,
  localB: Vec3,
  center: Vec3,
  halfExtents: Vec3,
  radius = 0
): number | null {
  const dx = localB.x - localA.x;
  const dy = localB.y - localA.y;
  const dz = localB.z - localA.z;

  const minX = center.x - halfExtents.x - radius;
  const maxX = center.x + halfExtents.x + radius;
  const minY = center.y - halfExtents.y - radius;
  const maxY = center.y + halfExtents.y + radius;
  const minZ = center.z - halfExtents.z - radius;
  const maxZ = center.z + halfExtents.z + radius;

  let tMin = 0;
  let tMax = 1;

  const axes: Array<[number, number, number, number]> = [
    [localA.x, dx, minX, maxX],
    [localA.y, dy, minY, maxY],
    [localA.z, dz, minZ, maxZ],
  ];

  for (let i = 0; i < 3; i++) {
    const [origin, dir, bMin, bMax] = axes[i];
    if (Math.abs(dir) < 1e-8) {
      if (origin < bMin || origin > bMax) return null;
      continue;
    }
    let t1 = (bMin - origin) / dir;
    let t2 = (bMax - origin) / dir;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  return tMin >= 0 && tMin <= 1 ? tMin : null;
}

/**
 * Tests a swept projectile segment [prevPos, nextPos] against an enemy component's
 * quaternion-rotated Oriented Bounding Box (when `halfExtents` is present) or sphere.
 * Returns normalized segment hit fraction t in [0, 1], or null if missed.
 */
export function testSweptComponentOBBHit(
  prevPos: Vec3,
  nextPos: Vec3,
  projRadius: number,
  enemyPos: Vec3,
  enemyQuat: Quat,
  comp: EnemyComponent
): number | null {
  if (comp.halfExtents) {
    // Transform segment endpoints into the enemy's local body frame so the component box rotates with the craft
    const localA = inverseRotateVecByQuat(
      { x: prevPos.x - enemyPos.x, y: prevPos.y - enemyPos.y, z: prevPos.z - enemyPos.z },
      enemyQuat
    );
    const localB = inverseRotateVecByQuat(
      { x: nextPos.x - enemyPos.x, y: nextPos.y - enemyPos.y, z: nextPos.z - enemyPos.z },
      enemyQuat
    );
    return intersectSegmentAABB(localA, localB, comp.offset, comp.halfExtents, projRadius);
  }

  const worldPos = getComponentWorldPosition(enemyPos, enemyQuat, comp.offset);
  const hitR = comp.hitboxRadius + projRadius;
  const dSq = segmentPointDistanceSq(prevPos, nextPos, worldPos);
  if (dSq > hitR * hitR) return null;
  const segLen = Math.hypot(nextPos.x - prevPos.x, nextPos.y - prevPos.y, nextPos.z - prevPos.z);
  if (segLen < 1e-6) return 0;
  const t = clamp(
    ((worldPos.x - prevPos.x) * (nextPos.x - prevPos.x) +
      (worldPos.y - prevPos.y) * (nextPos.y - prevPos.y) +
      (worldPos.z - prevPos.z) * (nextPos.z - prevPos.z)) /
      (segLen * segLen),
    0,
    1
  );
  return t;
}

/**
 * Tests a swept projectile segment [prevPos, nextPos] against all live components
 * of an enemy craft (quaternion-rotated OBB with spherical fallback).
 * Returns the earliest struck component along the segment, or null.
 */
export function testSweptComponentHit(
  prevPos: Vec3,
  nextPos: Vec3,
  projRadius: number,
  enemy: EnemyEntity
): EnemyComponent | null {
  let earliest: EnemyComponent | null = null;
  let earliestT = Infinity;

  for (let i = 0; i < enemy.components.length; i++) {
    const comp = enemy.components[i];
    if (comp.destroyed) continue;
    const t = testSweptComponentOBBHit(
      prevPos,
      nextPos,
      projRadius,
      enemy.position,
      enemy.quaternion,
      comp
    );
    if (t !== null && t < earliestT) {
      earliestT = t;
      earliest = comp;
    }
  }
  return earliest;
}

/**
 * Finds the live sub-system whose spherical hit volume is closest to `point` while within
 * `proximityRadius + comp.hitboxRadius`. Proximity-fused warheads detonate before reaching
 * the exact hull silhouette, so this resolves the blast to the nearest generator or turret.
 */
export function findNearestLiveComponentWithin(
  enemy: EnemyEntity,
  point: Vec3,
  proximityRadius: number
): EnemyComponent | null {
  let best: EnemyComponent | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < enemy.components.length; i++) {
    const comp = enemy.components[i];
    if (comp.destroyed) continue;
    const worldPos = getComponentWorldPosition(enemy.position, enemy.quaternion, comp.offset);
    const d = Math.hypot(point.x - worldPos.x, point.y - worldPos.y, point.z - worldPos.z);
    if (d <= proximityRadius + comp.hitboxRadius && d < bestDist) {
      bestDist = d;
      best = comp;
    }
  }
  return best;
}

export const COMPONENT_DAMAGE_SCALE = 0.9;
export const COMPONENT_HULL_BLEED_FRACTION = 0.4;

/**
 * Splits a hit absorbed by a sub-system between the component and the parent craft.
 * A component hit deals 90% of the raw damage to the component and only 40% bleeds
 * through to hull/shield, so destroying generators cannot be skipped by dumping
 * damage into the boss hull alone.
 */
export function splitComponentAndHullDamage(
  rawDamage: number,
  absorbedByComponent: boolean
): { componentDamage: number; hullDamage: number } {
  if (!absorbedByComponent) return { componentDamage: 0, hullDamage: rawDamage };
  return {
    componentDamage: rawDamage * COMPONENT_DAMAGE_SCALE,
    hullDamage: rawDamage * COMPONENT_HULL_BLEED_FRACTION,
  };
}

/**
 * Oriented plane-crossing test for relay rings and extraction gates.
 * Verifies:
 *  1) Segment [prevPos, nextPos] crosses the gate plane.
 *  2) Crossing occurs in the valid forward direction (along -normal matching gate orientation).
 *  3) Intersection point lies inside the gate's circular aperture (+ forgiving clearance).
 */
export function checkOrientedGateCrossing(
  prevPos: Vec3,
  nextPos: Vec3,
  gate: Pick<StructureEntity, 'position' | 'normal' | 'radius'>,
  clearance = 10
): { crossed: boolean; wrongDirection: boolean; radialError: number } {
  const n = vecNormalize(gate.normal);
  const dPrev = vecDot(
    {
      x: prevPos.x - gate.position.x,
      y: prevPos.y - gate.position.y,
      z: prevPos.z - gate.position.z,
    },
    n
  );
  const dNext = vecDot(
    {
      x: nextPos.x - gate.position.x,
      y: nextPos.y - gate.position.y,
      z: nextPos.z - gate.position.z,
    },
    n
  );

  const straddlesForward = dPrev >= 0 && dNext < 0;
  const straddlesReverse = dPrev <= 0 && dNext > 0;

  if (!straddlesForward && !straddlesReverse) {
    return { crossed: false, wrongDirection: false, radialError: Infinity };
  }

  const denom = dPrev - dNext;
  const t = Math.abs(denom) > 1e-6 ? clamp(dPrev / denom, 0, 1) : 0;
  const hitX = prevPos.x + (nextPos.x - prevPos.x) * t;
  const hitY = prevPos.y + (nextPos.y - prevPos.y) * t;
  const hitZ = prevPos.z + (nextPos.z - prevPos.z) * t;

  const radialError = Math.hypot(
    hitX - gate.position.x,
    hitY - gate.position.y,
    hitZ - gate.position.z
  );

  const insideAperture = radialError <= gate.radius + clearance;
  if (!insideAperture) {
    return { crossed: false, wrongDirection: false, radialError };
  }

  if (straddlesReverse) {
    return { crossed: false, wrongDirection: true, radialError };
  }

  return { crossed: true, wrongDirection: false, radialError };
}

/**
 * Directional shield damage calculation: hitting the front arc of a shielded craft absorbs extra energy.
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

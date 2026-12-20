import { clamp, rotateVecByQuat, vecDot, vecNormalize } from './flight';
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
 * Tests a swept projectile segment [prevPos, nextPos] against all live components
 * of an enemy craft (properly rotated in world space).
 * Returns the struck component if hit, or null.
 */
export function testSweptComponentHit(
  prevPos: Vec3,
  nextPos: Vec3,
  projRadius: number,
  enemy: EnemyEntity
): EnemyComponent | null {
  let closest: EnemyComponent | null = null;
  let closestDistSq = Infinity;

  for (let i = 0; i < enemy.components.length; i++) {
    const comp = enemy.components[i];
    if (comp.destroyed) continue;
    const worldPos = getComponentWorldPosition(enemy.position, enemy.quaternion, comp.offset);
    const hitR = comp.hitboxRadius + projRadius;
    const dSq = segmentPointDistanceSq(prevPos, nextPos, worldPos);
    if (dSq <= hitR * hitR && dSq < closestDistSq) {
      closestDistSq = dSq;
      closest = comp;
    }
  }
  return closest;
}

/**
 * Oriented plane-crossing test for relay rings and extraction gates.
 * Verifies:
 *  1) Segment [prevPos, nextPos] crosses the gate plane.
 *  2) Crossing occurs in the valid forward direction (along -normal or +normal matching gate orientation).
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

  // Check if segment straddles the plane (prev on entry side +, next on exit side -)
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

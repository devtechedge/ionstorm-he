import type { AircraftState, FlightAssists, FlightParams, InputFrame, Quat, Vec3 } from './types';

export const DEFAULT_FLIGHT_PARAMS: FlightParams = {
  mass: 11800,
  maxThrust: 132000,
  afterburnerMultiplier: 1.48,
  baseDrag: 0.00042,
  inducedDrag: 0.012,
  wingArea: 32,
  maxSpeed: 295, // m/s (~573 kts arcade-sim scale)
  overspeedThreshold: 265,
  stallSpeed: 54,
  cruiseSpeed: 138,
  minAltitude: 85,
  maxAltitude: 2400,
  pitchRate: 1.85,
  rollRate: 2.95,
  yawRate: 0.92,
  angularDamping: 6.2,
  turnLiftFactor: 1.15,
  maxG: 9.5,
  arenaRadius: 3400,
};

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function quatNormalize(q: Quat): Quat {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len < 1e-8) return { x: 0, y: 0, z: 0, w: 1 };
  const inv = 1 / len;
  return { x: q.x * inv, y: q.y * inv, z: q.z * inv, w: q.w * inv };
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
  const half = angle * 0.5;
  const s = Math.sin(half);
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(half) };
}

export function rotateVecByQuat(v: Vec3, q: Quat): Vec3 {
  const qx = q.x;
  const qy = q.y;
  const qz = q.z;
  const qw = q.w;
  const ix = qw * v.x + qy * v.z - qz * v.y;
  const iy = qw * v.y + qz * v.x - qx * v.z;
  const iz = qw * v.z + qx * v.y - qy * v.x;
  const iw = -qx * v.x - qy * v.y - qz * v.z;
  return {
    x: ix * qw + iw * -qx + iy * -qz - iz * -qy,
    y: iy * qw + iw * -qy + iz * -qx - ix * -qz,
    z: iz * qw + iw * -qz + ix * -qy - iy * -qx,
  };
}

export function inverseRotateVecByQuat(v: Vec3, q: Quat): Vec3 {
  return rotateVecByQuat(v, { x: -q.x, y: -q.y, z: -q.z, w: q.w });
}

export function getAircraftForward(q: Quat): Vec3 {
  return rotateVecByQuat({ x: 0, y: 0, z: -1 }, q);
}

export function getAircraftUp(q: Quat): Vec3 {
  return rotateVecByQuat({ x: 0, y: 1, z: 0 }, q);
}

export function getAircraftRight(q: Quat): Vec3 {
  return rotateVecByQuat({ x: 1, y: 0, z: 0 }, q);
}

export function vecLength(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function vecNormalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-8) return { x: 0, y: 0, z: -1 };
  const inv = 1 / len;
  return { x: v.x * inv, y: v.y * inv, z: v.z * inv };
}

export function vecDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vecCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function createInitialAircraftState(
  altitude = 580,
  speed = 138,
  headingRad = 0,
  startPos: Vec3 = { x: 0, y: altitude, z: 420 }
): AircraftState {
  const q = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, headingRad);
  const fwd = getAircraftForward(q);
  return {
    position: { x: startPos.x, y: altitude, z: startPos.z },
    velocity: { x: fwd.x * speed, y: fwd.y * speed, z: fwd.z * speed },
    quaternion: q,
    angularVelocity: { x: 0, y: 0, z: 0 },
    airspeed: speed,
    altitude,
    headingDeg: ((360 - (headingRad * 180) / Math.PI) % 360 + 360) % 360,
    pitchDeg: 0,
    rollDeg: 0,
    throttle: 0.68,
    afterburner: false,
    aoaDeg: 1.5,
    gLoad: 1.0,
    energy: altitude + (speed * speed) / (2 * 9.81),
    stalling: false,
    overspeed: false,
    fuel: 100,
    controlSurfacePitch: 0,
    controlSurfaceRoll: 0,
    controlSurfaceYaw: 0,
  };
}

export function applyDeadZone(value: number, deadZone: number): number {
  const abs = Math.abs(value);
  if (abs <= deadZone) return 0;
  const scaled = (abs - deadZone) / Math.max(1 - deadZone, 0.001);
  return Math.sign(value) * clamp(scaled, 0, 1);
}

/**
 * Deterministic fixed-timestep arcade-simulation flight dynamics.
 * Local aircraft frame: +X right, +Y up, -Z forward (nose).
 */
export function stepFlightPhysics(
  state: AircraftState,
  input: InputFrame,
  assists: FlightAssists,
  params: FlightParams,
  dt: number
): AircraftState {
  const safeDt = clamp(dt, 0.0001, 0.05);

  const throttleTarget = input.brake ? Math.min(input.throttle, 0.15) : clamp(input.throttle, 0, 1.2);
  const throttleLerp = 1 - Math.exp(-3.6 * safeDt);
  const nextThrottle = state.throttle + (throttleTarget - state.throttle) * throttleLerp;

  const canAfterburn = state.fuel > 2;
  const afterburnerActive = (input.afterburner || nextThrottle > 1.01) && canAfterburn && !input.brake;
  let nextFuel = state.fuel;
  if (afterburnerActive) {
    nextFuel = Math.max(0, nextFuel - 9.5 * safeDt);
  } else {
    nextFuel = Math.min(100, nextFuel + 5.2 * safeDt);
  }

  // Control authority scales smoothly with airspeed (dynamic pressure)
  const qbar = clamp((state.airspeed - 25) / (params.cruiseSpeed - 25), 0.38, 1.28);
  const stallAuthority = state.stalling ? 0.55 : 1.0;
  const authority = qbar * stallAuthority;

  const pitchInput = clamp(input.pitch, -1, 1);
  const rollInput = clamp(input.roll, -1, 1);
  const yawInput = clamp(input.yaw + assists.rudderTrim, -1, 1);

  const right = getAircraftRight(state.quaternion);
  const up = getAircraftUp(state.quaternion);
  const forward = getAircraftForward(state.quaternion);

  // Desired angular rates in local body frame
  let targetPitchRate = pitchInput * params.pitchRate * authority;
  let targetRollRate = -rollInput * params.rollRate * authority; // right roll -> negative Z rotation
  let targetYawRate = -yawInput * params.yawRate * authority;

  // Coordinated turn: banking gracefully induces yaw around world Y axis
  let worldTurnRate = 0;
  if (assists.coordinatedTurn) {
    const bankSin = clamp(-right.y, -0.95, 0.95); // positive when banked right
    worldTurnRate = -bankSin * 0.92 * (0.55 + 0.45 * clamp(params.cruiseSpeed / Math.max(state.airspeed, 40), 0.5, 1.25));
  }

  // Gentle auto-level when player releases stick
  if (assists.autoLevel && Math.abs(rollInput) < 0.05 && up.y > 0.15) {
    const wingTilt = right.y; // > 0 means left wing down (rolled right)
    targetRollRate += wingTilt * 1.15;
  }

  // Stall protection gently nudges nose down and prevents unrecoverable spin
  if (assists.stallProtect && state.airspeed < params.stallSpeed + 12) {
    const noseUp = forward.y;
    if (noseUp > 0.18 && pitchInput > 0) {
      targetPitchRate *= 0.35;
    }
    if (state.airspeed < params.stallSpeed) {
      targetPitchRate -= clamp(noseUp * 1.2, 0.1, 0.6);
    }
  }

  // Altitude floor protection: smooth ground-effect recovery above cloud floor
  if (state.position.y < params.minAltitude + 110 && forward.y < 0.1) {
    const urgency = clamp((params.minAltitude + 110 - state.position.y) / 110, 0, 1);
    targetPitchRate += urgency * 1.6;
  }
  // Altitude ceiling soft pushback
  if (state.position.y > params.maxAltitude - 140 && forward.y > 0) {
    const urgency = clamp((state.position.y - (params.maxAltitude - 140)) / 140, 0, 1);
    targetPitchRate -= urgency * 1.4;
  }

  // Soft perimeter turnback when flying far outside the Veyra Expanse combat zone
  const horizDist = Math.hypot(state.position.x, state.position.z);
  if (horizDist > params.arenaRadius) {
    const toCenter = vecNormalize({ x: -state.position.x, y: 0, z: -state.position.z });
    const crossY = forward.x * toCenter.z - forward.z * toCenter.x;
    const edgeUrgency = clamp((horizDist - params.arenaRadius) / 450, 0, 1);
    targetYawRate += clamp(crossY * -2.2 * edgeUrgency, -1.35, 1.35);
    targetRollRate += clamp(crossY * -1.4 * edgeUrgency, -1.1, 1.1);
  }

  // Damped angular velocity response
  const angLerp = 1 - Math.exp(-params.angularDamping * safeDt);
  const wx = state.angularVelocity.x + (targetPitchRate - state.angularVelocity.x) * angLerp;
  const wy = state.angularVelocity.y + (targetYawRate - state.angularVelocity.y) * angLerp;
  const wz = state.angularVelocity.z + (targetRollRate - state.angularVelocity.z) * angLerp;

  // Integrate orientation quaternion: world coordinated turn * (q * dQ(local))
  const qWorldTurn = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, worldTurnRate * safeDt);
  const qPitch = quatFromAxisAngle({ x: 1, y: 0, z: 0 }, wx * safeDt);
  const qYaw = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, wy * safeDt);
  const qRoll = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, wz * safeDt);
  const localIntegrated = quatMultiply(quatMultiply(quatMultiply(state.quaternion, qYaw), qPitch), qRoll);
  const nextQuat = quatNormalize(quatMultiply(qWorldTurn, localIntegrated));

  const nextFwd = getAircraftForward(nextQuat);
  const nextUp = getAircraftUp(nextQuat);
  const nextRight = getAircraftRight(nextQuat);

  // Decompose velocity into local body frame to compute Angle of Attack & aerodynamic drag/lift
  const localVel = inverseRotateVecByQuat(state.velocity, nextQuat);
  const speed = Math.max(vecLength(state.velocity), 1);
  const forwardSpeed = Math.max(-localVel.z, 0.1);
  const aoaRad = Math.atan2(-localVel.y, Math.max(forwardSpeed, 15));
  const aoaDeg = clamp((aoaRad * 180) / Math.PI, -28, 35);

  // Aerodynamic forces: thrust along nose, drag opposite velocity, lift aligning velocity toward nose
  const effectiveThrottle = clamp(nextThrottle, 0, 1);
  const airDensity = clamp(1 - (state.position.y / 6500) * 0.45, 0.45, 1.0);
  const idleFactor = input.brake ? 0.04 : 0.14;
  const thrustMag =
    params.maxThrust *
    (idleFactor + (1 - idleFactor) * effectiveThrottle) *
    (afterburnerActive ? params.afterburnerMultiplier : 1.0) *
    (0.76 + 0.24 * airDensity);

  const brakeDrag = input.brake ? 0.0085 : 0;
  const gDrag = Math.max(0, Math.abs(wx) * 0.65) * params.inducedDrag;
  const dragMag = (params.baseDrag * 0.48 + brakeDrag + gDrag * 0.45) * speed * speed * airDensity * params.mass * 0.00055;

  // Compute longitudinal acceleration along nose + gravity component
  const gravity = 9.81;
  const forwardAccel = (thrustMag - dragMag) / params.mass - gravity * nextFwd.y * 0.92 + (input.brake ? -14.5 : 0) + (afterburnerActive ? 18.0 : 0);
  const nextSpeed = clamp(speed + forwardAccel * safeDt, 28, params.maxSpeed);

  // Arcade-sim velocity vector alignment: high lift turns velocity smoothly toward nose with AoA lag
  const alignmentRate = clamp((nextSpeed / params.cruiseSpeed) * 4.4 * params.turnLiftFactor, 1.4, 7.2);
  const alignAlpha = 1 - Math.exp(-alignmentRate * safeDt);
  const desiredVx = nextFwd.x * nextSpeed;
  const desiredVy = nextFwd.y * nextSpeed;
  const desiredVz = nextFwd.z * nextSpeed;

  let vx = state.velocity.x + (desiredVx - state.velocity.x) * alignAlpha;
  let vy = state.velocity.y + (desiredVy - state.velocity.y) * alignAlpha;
  let vz = state.velocity.z + (desiredVz - state.velocity.z) * alignAlpha;

  // Subtle stall sink when below stall speed
  const stalling = nextSpeed < params.stallSpeed;
  if (stalling) {
    vy -= (params.stallSpeed - nextSpeed) * 0.45 * safeDt;
  }

  // Re-normalize velocity to computed nextSpeed to keep energy realistic
  const vLen = Math.hypot(vx, vy, vz);
  if (vLen > 0.001) {
    const scale = nextSpeed / vLen;
    vx *= scale;
    vy *= scale;
    vz *= scale;
  }

  // Integrate position
  let px = state.position.x + vx * safeDt;
  let py = state.position.y + vy * safeDt;
  let pz = state.position.z + vz * safeDt;

  // Hard floor & ceiling safety clamps
  if (py < params.minAltitude) {
    py = params.minAltitude;
    if (vy < 0) vy = 0;
  } else if (py > params.maxAltitude) {
    py = params.maxAltitude;
    if (vy > 0) vy = 0;
  }

  // Compute G-load from centripetal acceleration + normal gravity component
  const turnAccelY = (vy - state.velocity.y) / safeDt + gravity;
  const dvx = (vx - state.velocity.x) / safeDt;
  const dvz = (vz - state.velocity.z) / safeDt;
  const normalAccel = dvx * nextUp.x + turnAccelY * nextUp.y + dvz * nextUp.z;
  const rawG = normalAccel / gravity;
  const gLerp = 1 - Math.exp(-8 * safeDt);
  const gLoad = clamp(state.gLoad + (rawG - state.gLoad) * gLerp, -3.5, params.maxG);

  // Heading, pitch, roll telemetry
  const headingRad = Math.atan2(-nextFwd.x, -nextFwd.z);
  const headingDeg = (((headingRad * 180) / Math.PI) % 360 + 360) % 360;
  const pitchDeg = (Math.asin(clamp(nextFwd.y, -1, 1)) * 180) / Math.PI;
  const rollDeg = (Math.atan2(nextRight.y, nextUp.y) * 180) / Math.PI;

  const surfLerp = 1 - Math.exp(-12 * safeDt);

  return {
    position: { x: px, y: py, z: pz },
    velocity: { x: vx, y: vy, z: vz },
    quaternion: nextQuat,
    angularVelocity: { x: wx, y: wy, z: wz },
    airspeed: nextSpeed,
    altitude: py,
    headingDeg,
    pitchDeg,
    rollDeg,
    throttle: nextThrottle,
    afterburner: afterburnerActive,
    aoaDeg,
    gLoad,
    energy: py + (nextSpeed * nextSpeed) / (2 * gravity),
    stalling,
    overspeed: nextSpeed > params.overspeedThreshold,
    fuel: nextFuel,
    controlSurfacePitch: state.controlSurfacePitch + (pitchInput - state.controlSurfacePitch) * surfLerp,
    controlSurfaceRoll: state.controlSurfaceRoll + (rollInput - state.controlSurfaceRoll) * surfLerp,
    controlSurfaceYaw: state.controlSurfaceYaw + (yawInput - state.controlSurfaceYaw) * surfLerp,
  };
}

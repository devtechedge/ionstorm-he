import type {
  AircraftState,
  FlightAssists,
  FlightParams,
  InputFrame,
  Quat,
  Vec3,
  WeatherSample,
} from './types';

export const GRAVITY = 9.81;

/**
 * Simplified atmospheric & aerodynamic parameters for the VX-9 Wraith interceptor.
 * Note: This is an arcade-accessible aerodynamic force model (not a full 6-DOF CFD solver).
 * Airspeed, altitude, thrust, mass, and wing area use game-tuned SI-inspired values
 * so dogfights remain crisp and readable on mobile displays.
 */
export const DEFAULT_FLIGHT_PARAMS: FlightParams = {
  mass: 11800, // kg
  maxThrust: 192000, // N (dry mil power)
  afterburnerMultiplier: 1.62,
  wingArea: 32, // m^2
  baseDragCoeff: 0.028, // CD0 parasite drag
  inducedDragFactor: 0.095, // k in CD = CD0 + k*CL^2
  liftSlope: 4.35, // dCL / dAlpha (1/rad)
  zeroLiftAoARad: 0.028, // slight positive camber
  maxCL: 1.48,
  stallAoADeg: 19.5,
  overspeedDragStart: 262,
  maxSpeed: 305, // m/s (~593 kts arcade-sim envelope)
  overspeedThreshold: 268,
  stallSpeed: 64,
  cruiseSpeed: 142,
  minAltitude: 85,
  maxAltitude: 2450,
  pitchRate: 1.92,
  rollRate: 3.1,
  yawRate: 0.94,
  angularDamping: 6.4,
  pitchInertia: 1.0,
  rollInertia: 0.72,
  yawInertia: 1.35,
  maxG: 9.5,
  minG: -3.5,
  arenaRadius: 3400,
};

export const NEUTRAL_WEATHER: WeatherSample = {
  airDensityMult: 1,
  wind: { x: 0, y: 0, z: 0 },
  turbulence: { x: 0, y: 0, z: 0 },
  turbulenceIntensity: 0,
  visibilityMult: 1,
  ionInterference: 0,
  inCloud: false,
  lightningWarning: false,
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

export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.9995) {
    return quatNormalize({
      x: a.x + (bx - a.x) * t,
      y: a.y + (by - a.y) * t,
      z: a.z + (bz - a.z) * t,
      w: a.w + (bw - a.w) * t,
    });
  }
  const theta0 = Math.acos(clamp(dot, -1, 1));
  const theta = theta0 * t;
  const sinTheta = Math.sin(theta);
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
  const s1 = sinTheta / sinTheta0;
  return quatNormalize({
    x: s0 * a.x + s1 * bx,
    y: s0 * a.y + s1 * by,
    z: s0 * a.z + s1 * bz,
    w: s0 * a.w + s1 * bw,
  });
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

/**
 * Exponential ISA-inspired air density curve (kg/m^3).
 * Uses compressed scale height so altitude changes inside the Veyra Expanse
 * (85m - 2450m) produce noticeable aerodynamic density differences.
 */
export function computeAirDensity(altitudeM: number, densityMult = 1.0): number {
  const rho0 = 1.225;
  const effectiveH = clamp(altitudeM, 0, 12000);
  const scaleHeight = 5200; // compressed for playable high-altitude gameplay feel
  return clamp(rho0 * Math.exp(-effectiveH / scaleHeight) * densityMult, 0.38, 1.35);
}

/**
 * Lift coefficient CL(alpha) with smooth linear regime and post-stall drop-off.
 */
export function computeLiftCoefficient(aoaRad: number, params: FlightParams): { cl: number; stallFactor: number } {
  const stallRad = (params.stallAoADeg * Math.PI) / 180;
  const effectiveAoA = aoaRad + params.zeroLiftAoARad;
  const absAoA = Math.abs(effectiveAoA);

  if (absAoA <= stallRad) {
    const rawCl = params.liftSlope * effectiveAoA;
    return {
      cl: clamp(rawCl, -params.maxCL, params.maxCL),
      stallFactor: 0,
    };
  }

  // Smooth post-stall separation curve: lift decays gracefully rather than teleporting
  const over = clamp((absAoA - stallRad) / (0.55), 0, 1);
  const peak = Math.sign(effectiveAoA) * Math.min(params.maxCL, params.liftSlope * stallRad);
  const separated = Math.sign(effectiveAoA) * 0.42 * Math.sin(clamp(absAoA, 0, Math.PI * 0.5) * 2);
  return {
    cl: peak * (1 - over) + separated * over,
    stallFactor: over,
  };
}

/**
 * Drag coefficient CD = CD0 + k*CL^2 + stall separation + transonic/overspeed + airbrake.
 */
export function computeDragCoefficient(
  cl: number,
  stallFactor: number,
  airspeed: number,
  brake: boolean,
  params: FlightParams
): number {
  const induced = params.inducedDragFactor * cl * cl;
  const stallDrag = stallFactor * 0.55;
  const overspeedExcess = Math.max(0, airspeed - params.overspeedDragStart) / 60;
  const waveDrag = overspeedExcess * overspeedExcess * 0.085;
  const brakeDrag = brake ? 0.62 : 0;
  return params.baseDragCoeff + induced + stallDrag + waveDrag + brakeDrag;
}

export function createInitialAircraftState(
  altitude = 580,
  speed = 142,
  headingRad = 0,
  startPos: Vec3 = { x: 0, y: altitude, z: 420 }
): AircraftState {
  const q = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, headingRad);
  const fwd = getAircraftForward(q);
  const rho = computeAirDensity(altitude);
  const qbar = 0.5 * rho * speed * speed;
  return {
    position: { x: startPos.x, y: altitude, z: startPos.z },
    prevPosition: { x: startPos.x, y: altitude, z: startPos.z },
    velocity: { x: fwd.x * speed, y: fwd.y * speed, z: fwd.z * speed },
    quaternion: q,
    prevQuaternion: { ...q },
    angularVelocity: { x: 0, y: 0, z: 0 },
    airspeed: speed,
    altitude,
    headingDeg: ((360 - (headingRad * 180) / Math.PI) % 360 + 360) % 360,
    pitchDeg: 0,
    rollDeg: 0,
    throttle: 0.68,
    afterburner: false,
    aoaDeg: 1.6,
    sideslipDeg: 0,
    gLoad: 1.0,
    dynamicPressureKpa: qbar / 1000,
    airDensityKgM3: rho,
    liftForceN: DEFAULT_FLIGHT_PARAMS.mass * GRAVITY,
    dragForceN: qbar * DEFAULT_FLIGHT_PARAMS.wingArea * DEFAULT_FLIGHT_PARAMS.baseDragCoeff,
    energy: altitude + (speed * speed) / (2 * GRAVITY),
    verticalSpeedMps: 0,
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

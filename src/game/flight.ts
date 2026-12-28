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
  maxThrust: 195000, // N (dry mil power)
  afterburnerMultiplier: 1.62,
  wingArea: 46, // m^2 (low wing loading keeps hard turns snappy at combat speeds)
  // Drag is deliberately high so thrust and drag balance at playable speeds: steady level speed
  // is about 230 m/s at 0.68 throttle, 270 m/s at full mil power and 305 m/s in afterburner.
  baseDragCoeff: 0.105, // CD0 parasite drag
  inducedDragFactor: 0.06, // k in CD = CD0 + k*CL^2 (hard turns bleed speed toward corner speed)
  liftSlope: 5.2, // dCL / dAlpha (1/rad)
  zeroLiftAoARad: 0.028, // slight positive camber
  maxCL: 1.75,
  stallAoADeg: 19.5,
  overspeedDragStart: 275,
  maxSpeed: 365, // m/s (~710 kts arcade envelope; afterburner territory)
  overspeedThreshold: 268,
  stallSpeed: 64,
  cruiseSpeed: 142,
  minAltitude: 85,
  maxAltitude: 2450,
  pitchRate: 1.45,
  rollRate: 2.9,
  yawRate: 0.9,
  angularDamping: 8.0,
  pitchInertia: 1.0,
  rollInertia: 0.72,
  yawInertia: 1.35,
  maxG: 13.5,
  minG: -5.0,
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
    headingDeg: (((headingRad * 180) / Math.PI) % 360 + 360) % 360,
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

/**
 * Soft arena turnback for the player: beyond `arenaRadius` the jet and its velocity vector are
 * rotated around the world Y axis back toward the centre, at a rate that grows with how far
 * outside it has flown. Compass heading is h = atan2(forward.x, -forward.z) (north 0, east
 * +90) and a positive rotation about +Y decreases h, so a positive (right-hand) heading
 * change needs `rotationSign = -1`. A heading pointing straight outward has no preferred side,
 * so it commits to a right-hand turn and never flips at the antipode.
 */
export function computeArenaTurnback(
  pos: Vec3,
  forward: Vec3,
  arenaRadius: number
): { rotationSign: number; urgency: number; yawErrorRad: number } {
  const horizDist = Math.hypot(pos.x, pos.z);
  if (horizDist <= arenaRadius) return { rotationSign: 0, urgency: 0, yawErrorRad: 0 };
  const urgency = clamp((horizDist - arenaRadius) / 480, 0, 1);
  const centerHeading = Math.atan2(-pos.x, pos.z); // direction from the jet toward the centre
  const heading = Math.atan2(forward.x, -forward.z);
  let yawErrorRad = Math.atan2(Math.sin(centerHeading - heading), Math.cos(centerHeading - heading));
  if (Math.abs(yawErrorRad) > Math.PI - 0.25) {
    yawErrorRad = 0.9; // flying straight out: pick a right-hand turn
  }
  return { rotationSign: yawErrorRad >= 0 ? -1 : 1, urgency, yawErrorRad };
}

export function applyDeadZone(value: number, deadZone: number): number {
  const abs = Math.abs(value);
  if (abs <= deadZone) return 0;
  const scaled = (abs - deadZone) / Math.max(1 - deadZone, 0.001);
  return Math.sign(value) * clamp(scaled, 0, 1);
}

/**
 * Deterministic fixed-timestep simplified aerodynamic force simulation.
 * Local aircraft frame: +X right, +Y up, -Z forward (nose).
 * Velocity is integrated from actual thrust, aerodynamic lift, parasite/induced drag,
 * sideforce weathercock restoring force, gravity, and optional weather wind/turbulence.
 */
export function stepFlightPhysics(
  state: AircraftState,
  input: InputFrame,
  assists: FlightAssists,
  params: FlightParams,
  dt: number,
  weather: WeatherSample = NEUTRAL_WEATHER
): AircraftState {
  const safeDt = clamp(dt, 0.0001, 0.05);

  const throttleTarget = input.brake ? Math.min(input.throttle, 0.12) : clamp(input.throttle, 0, 1.2);
  const throttleLerp = 1 - Math.exp(-3.8 * safeDt);
  const nextThrottle = state.throttle + (throttleTarget - state.throttle) * throttleLerp;

  const canAfterburn = state.fuel > 1.5;
  const afterburnerActive = (input.afterburner || nextThrottle > 1.01) && canAfterburn && !input.brake;
  const nextFuel = afterburnerActive
    ? Math.max(0, state.fuel - 7.0 * safeDt)
    : Math.min(100, state.fuel + 8.0 * safeDt);

  // Air density & relative air velocity (accounting for wind shear)
  const rho = computeAirDensity(state.position.y, weather.airDensityMult);
  const airVel: Vec3 = {
    x: state.velocity.x - weather.wind.x,
    y: state.velocity.y - weather.wind.y,
    z: state.velocity.z - weather.wind.z,
  };
  const airspeedBefore = Math.max(vecLength(airVel), 1);
  const qBefore = 0.5 * rho * airspeedBefore * airspeedBefore;

  // Control authority scales smoothly with dynamic pressure (softened at low speed / stall)
  const qRef = 0.5 * 1.15 * params.cruiseSpeed * params.cruiseSpeed;
  const qAuthority = clamp(Math.pow(qBefore / Math.max(qRef, 1), 0.36), 0.34, 1.3);
  const stallAuthority = state.stalling ? 0.52 : 1.0;
  // Overspeed stiffens roll slightly for authentic compressibility feel
  const overspeedStiff = state.airspeed > params.overspeedThreshold ? 0.86 : 1.0;
  const authority = qAuthority * stallAuthority * overspeedStiff;

  const pitchInput = clamp(input.pitch, -1, 1);
  const rollInput = clamp(input.roll, -1, 1);
  const yawInput = clamp(input.yaw + assists.rudderTrim, -1, 1);

  const right = getAircraftRight(state.quaternion);
  const up = getAircraftUp(state.quaternion);
  const forward = getAircraftForward(state.quaternion);

  // Desired angular rates in local body frame
  let targetPitchRate = pitchInput * params.pitchRate * authority;
  let targetRollRate = -rollInput * params.rollRate * authority; // right bank -> negative Z rotation
  const targetYawRate = -yawInput * params.yawRate * authority;

  // Signed bank angle: 0 = wings level, negative = right bank, +-PI = inverted.
  const bankAngle = Math.atan2(right.y, up.y);
  if (assists.autoLevel) {
    // Assisted banking: the roll stick selects a bank angle (up to ~72 deg) that is held while
    // pressed and leveled smoothly when released, always by the shortest arc (the old auto-level
    // added roll in the wrong direction and stalled inverted past the knife edge).
    const targetBank = -rollInput * 1.26;
    const maxRollRate = params.rollRate * authority * 1.15;
    targetRollRate = clamp((targetBank - bankAngle) * 3.8, -maxRollRate, maxRollRate);
  }

  // Coordinated turn: a moderate bank-to-yaw assist nudges the nose around the turn; most of the
  // turn still comes from banking and pulling, so holding a bank alone does not swing wildly.
  let worldTurnRate = 0;
  if (assists.coordinatedTurn) {
    const bankSin = clamp(-right.y, -0.95, 0.95);
    const speedTerm = clamp(params.cruiseSpeed / Math.max(airspeedBefore, 48), 0.48, 1.25);
    worldTurnRate = -bankSin * 0.5 * (0.55 + 0.45 * speedTerm);
  }

  // Fly-by-wire angle-of-attack limiter (stall protection assist): soften the pitch command as
  // the wing approaches its critical AoA so a full pull holds CL near CLmax instead of rotating
  // the nose into deep stall, where lift collapses and hard pulls feel mushy.
  if (assists.stallProtect && pitchInput !== 0) {
    const aoaMargin = params.stallAoADeg - 3.0; // degrees
    const toward = pitchInput > 0 ? state.aoaDeg : -state.aoaDeg; // AoA in the commanded direction
    const allowance = clamp((aoaMargin - toward) / 6.5, 0, 1);
    if (toward > aoaMargin - 6.5) {
      const dir = Math.sign(pitchInput);
      const overshoot = toward > aoaMargin ? clamp((toward - aoaMargin) * 0.35, 0, 1.4) : 0;
      targetPitchRate = dir * Math.abs(targetPitchRate) * allowance - dir * overshoot;
    }
    if (airspeedBefore < params.stallSpeed && pitchInput > 0 && forward.y > 0.1) {
      targetPitchRate -= clamp(forward.y * 1.3 + 0.18, 0.12, 0.72);
    }
  }

  // Structural G-load soft limiter keeps sustained pulls inside airframe envelope
  if (state.gLoad > params.maxG * 0.92 && pitchInput > 0) {
    targetPitchRate *= 0.55;
  }

  // Altitude floor & ceiling soft recovery
  if (state.position.y < params.minAltitude + 115 && forward.y < 0.12) {
    const urgency = clamp((params.minAltitude + 115 - state.position.y) / 115, 0, 1);
    targetPitchRate += urgency * 1.75;
  }
  if (state.position.y > params.maxAltitude - 140 && forward.y > 0) {
    const urgency = clamp((state.position.y - (params.maxAltitude - 140)) / 140, 0, 1);
    targetPitchRate -= urgency * 1.45;
  }

  // Combat perimeter soft turnback is applied to the integrated state (quaternion + velocity)
  // below, because rotating only the nose could not bring the flight path back in time.

  // Rotational inertia & aerodynamic damping (distinct per axis)
  const dampPitch = 1 - Math.exp(-(params.angularDamping / params.pitchInertia) * safeDt);
  const dampYaw = 1 - Math.exp(-(params.angularDamping / params.yawInertia) * safeDt);
  const dampRoll = 1 - Math.exp(-(params.angularDamping / params.rollInertia) * safeDt);

  let wx = state.angularVelocity.x + (targetPitchRate - state.angularVelocity.x) * dampPitch;
  const wy = state.angularVelocity.y + (targetYawRate - state.angularVelocity.y) * dampYaw;
  let wz = state.angularVelocity.z + (targetRollRate - state.angularVelocity.z) * dampRoll;

  // Deterministic aerodynamic stall/overspeed/turbulence buffet torques
  if (state.stalling) {
    wx += -0.28 * safeDt;
    wz += Math.sin(state.position.z * 0.17 + state.position.x * 0.13) * 0.85 * safeDt;
  }
  if (weather.turbulenceIntensity > 0.01) {
    wx += weather.turbulence.y * 0.018 * safeDt;
    wz += weather.turbulence.x * 0.028 * safeDt;
  }

  // Integrate orientation quaternion
  const qWorldTurn = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, worldTurnRate * safeDt);
  const qPitch = quatFromAxisAngle({ x: 1, y: 0, z: 0 }, wx * safeDt);
  const qYaw = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, wy * safeDt);
  const qRoll = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, wz * safeDt);
  const localIntegrated = quatMultiply(quatMultiply(quatMultiply(state.quaternion, qYaw), qPitch), qRoll);
  let nextQuat = quatNormalize(quatMultiply(qWorldTurn, localIntegrated));

  let nextFwd = getAircraftForward(nextQuat);
  let nextUp = getAircraftUp(nextQuat);
  let nextRight = getAircraftRight(nextQuat);

  // Decompose air-relative velocity into local body axes to compute AoA and sideslip
  const localAirVel = inverseRotateVecByQuat(airVel, nextQuat);
  const forwardAir = Math.max(-localAirVel.z, 1);
  const aoaRad = clamp(Math.atan2(-localAirVel.y, Math.max(forwardAir, 14)), -0.62, 0.72);
  const sideslipRad = clamp(Math.atan2(localAirVel.x, Math.max(forwardAir, 14)), -0.5, 0.5);
  const aoaDeg = (aoaRad * 180) / Math.PI;
  const sideslipDeg = (sideslipRad * 180) / Math.PI;

  // Aerodynamic forces: Lift (perpendicular to airflow in wing-up plane), Drag (opposite airflow)
  const { cl, stallFactor } = computeLiftCoefficient(aoaRad, params);
  const cd = computeDragCoefficient(cl, stallFactor, airspeedBefore, input.brake, params);

  const qDynamic = 0.5 * rho * airspeedBefore * airspeedBefore;
  const rawLiftMag = qDynamic * params.wingArea * cl;
  // Clamp lift force to keep airframe inside structural G envelope
  const maxLiftN = params.mass * GRAVITY * params.maxG;
  const minLiftN = params.mass * GRAVITY * params.minG;
  const liftMag = clamp(rawLiftMag, minLiftN, maxLiftN);
  const dragMag = qDynamic * params.wingArea * cd;

  // Airspeed unit vector & wing-lift normal perpendicular to relative wind
  const velDir = vecNormalize(airVel);
  const rawLiftDir = {
    x: nextUp.x - velDir.x * vecDot(nextUp, velDir),
    y: nextUp.y - velDir.y * vecDot(nextUp, velDir),
    z: nextUp.z - velDir.z * vecDot(nextUp, velDir),
  };
  const liftDir = vecLength(rawLiftDir) > 1e-4 ? vecNormalize(rawLiftDir) : nextUp;

  // Weathercock lateral restoring force dampens sideslip organically without snapping velocity
  const sideForceMag = -qDynamic * params.wingArea * 0.42 * sideslipRad;

  // Thrust along body forward axis, modulated by air density and throttle/afterburner
  const effectiveThrottle = clamp(nextThrottle, 0, 1);
  const idleFactor = input.brake ? 0.03 : 0.14;
  const densityThrustFactor = clamp(0.68 + 0.32 * (rho / 1.225), 0.65, 1.05);
  const thrustMag =
    params.maxThrust *
    (idleFactor + (1 - idleFactor) * effectiveThrottle) *
    (afterburnerActive ? params.afterburnerMultiplier : 1.0) *
    densityThrustFactor;

  // Assist lift support: keeps steady level flight pleasant without canceling energy loss in steep turns
  const trimLiftAssist =
    assists.autoLevel && Math.abs(pitchInput) < 0.05 && Math.abs(aoaDeg) < 8 && airspeedBefore > params.stallSpeed + 8
      ? Math.max(0, params.mass * GRAVITY * nextUp.y - liftMag) * 0.62
      : 0;

  // Total world-space acceleration F/m
  const invMass = 1 / params.mass;
  const fx =
    nextFwd.x * thrustMag -
    velDir.x * dragMag +
    liftDir.x * (liftMag + trimLiftAssist) +
    nextRight.x * sideForceMag +
    weather.turbulence.x * params.mass * 0.55;
  const fy =
    nextFwd.y * thrustMag -
    velDir.y * dragMag +
    liftDir.y * (liftMag + trimLiftAssist) +
    nextRight.y * sideForceMag -
    params.mass * GRAVITY +
    weather.turbulence.y * params.mass * 0.55;
  const fz =
    nextFwd.z * thrustMag -
    velDir.z * dragMag +
    liftDir.z * (liftMag + trimLiftAssist) +
    nextRight.z * sideForceMag +
    weather.turbulence.z * params.mass * 0.55;

  let vx = state.velocity.x + fx * invMass * safeDt;
  let vy = state.velocity.y + fy * invMass * safeDt;
  let vz = state.velocity.z + fz * invMass * safeDt;

  // Mild speed-vector cohesion keeps arcade controls responsive while preserving real inertia & AoA lag
  const nextRawSpeed = Math.hypot(vx, vy, vz);
  const clampedSpeed = clamp(nextRawSpeed, 28, params.maxSpeed);
  if (nextRawSpeed > 0.01 && Math.abs(nextRawSpeed - clampedSpeed) > 0.01) {
    const s = clampedSpeed / nextRawSpeed;
    vx *= s;
    vy *= s;
    vz *= s;
  }

  // Integrate position
  const px = state.position.x + vx * safeDt;
  let py = state.position.y + vy * safeDt;
  const pz = state.position.z + vz * safeDt;

  if (py < params.minAltitude) {
    py = params.minAltitude;
    if (vy < 0) vy = 0;
  } else if (py > params.maxAltitude) {
    py = params.maxAltitude;
    if (vy > 0) vy = 0;
  }

  // Combat perimeter assist: beyond the arena radius, smoothly rotate both the airframe and its
  // velocity vector around world Y back toward the centre.
  const arenaTurn = computeArenaTurnback({ x: px, y: py, z: pz }, nextFwd, params.arenaRadius);
  if (arenaTurn.urgency > 0) {
    const turn = arenaTurn.rotationSign * 1.9 * arenaTurn.urgency * safeDt;
    nextQuat = quatNormalize(quatMultiply(quatFromAxisAngle({ x: 0, y: 1, z: 0 }, turn), nextQuat));
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const rvx = vx * c + vz * s;
    const rvz = -vx * s + vz * c;
    vx = rvx;
    vz = rvz;
    nextFwd = getAircraftForward(nextQuat);
    nextUp = getAircraftUp(nextQuat);
    nextRight = getAircraftRight(nextQuat);
  }

  // Actual normal G-load experienced by pilot & airframe
  const dvx = (vx - state.velocity.x) / safeDt;
  const dvy = (vy - state.velocity.y) / safeDt + GRAVITY;
  const dvz = (vz - state.velocity.z) / safeDt;
  const normalAccel = dvx * nextUp.x + dvy * nextUp.y + dvz * nextUp.z;
  const gLerp = 1 - Math.exp(-8.5 * safeDt);
  const gLoad = clamp(state.gLoad + (normalAccel / GRAVITY - state.gLoad) * gLerp, params.minG, params.maxG);

  // Stall detection considers BOTH low airspeed AND high AoA
  const stalling = clampedSpeed < params.stallSpeed || (Math.abs(aoaDeg) > params.stallAoADeg && clampedSpeed < params.cruiseSpeed * 0.95);
  const overspeed = clampedSpeed > params.overspeedThreshold;

  // Telemetry angles (compass heading: north 0, east 90 so turning right increases the readout)
  const headingRad = Math.atan2(nextFwd.x, -nextFwd.z);
  const headingDeg = (((headingRad * 180) / Math.PI) % 360 + 360) % 360;
  const pitchDeg = (Math.asin(clamp(nextFwd.y, -1, 1)) * 180) / Math.PI;
  const rollDeg = (Math.atan2(nextRight.y, nextUp.y) * 180) / Math.PI;

  const surfLerp = 1 - Math.exp(-12 * safeDt);

  return {
    position: { x: px, y: py, z: pz },
    prevPosition: { ...state.position },
    velocity: { x: vx, y: vy, z: vz },
    quaternion: nextQuat,
    prevQuaternion: { ...state.quaternion },
    angularVelocity: { x: wx, y: wy, z: wz },
    airspeed: clampedSpeed,
    altitude: py,
    headingDeg,
    pitchDeg,
    rollDeg,
    throttle: nextThrottle,
    afterburner: afterburnerActive,
    aoaDeg,
    sideslipDeg,
    gLoad,
    dynamicPressureKpa: qDynamic / 1000,
    airDensityKgM3: rho,
    liftForceN: liftMag,
    dragForceN: dragMag,
    energy: py + (clampedSpeed * clampedSpeed) / (2 * GRAVITY),
    verticalSpeedMps: vy,
    stalling,
    overspeed,
    fuel: nextFuel,
    controlSurfacePitch: state.controlSurfacePitch + (pitchInput - state.controlSurfacePitch) * surfLerp,
    controlSurfaceRoll: state.controlSurfaceRoll + (rollInput - state.controlSurfaceRoll) * surfLerp,
    controlSurfaceYaw: state.controlSurfaceYaw + (yawInput - state.controlSurfaceYaw) * surfLerp,
  };
}

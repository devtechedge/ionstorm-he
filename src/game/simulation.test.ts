import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDeadZone,
  computeAirDensity,
  computeDragCoefficient,
  computeLiftCoefficient,
  createInitialAircraftState,
  DEFAULT_FLIGHT_PARAMS,
  getAircraftForward,
  NEUTRAL_WEATHER,
  stepFlightPhysics,
} from './flight';
import {
  applyDirectionalDamage,
  checkOrientedGateCrossing,
  getComponentWorldPosition,
  intersectSegmentAABB,
  segmentPointDistanceSq,
  testSweptComponentHit,
  testSweptComponentOBBHit,
} from './collision';
import {
  computeLeadPoint,
  computeRwrBearingDeg,
  createInitialWeaponState,
  evaluateFlareSpoofProbability,
  stepMissileGuidance,
  updateMissileLock,
  updateWeaponCooldowns,
} from './weapons';
import {
  assignAttackTokens,
  createEnemyEntity,
  ENEMY_SPECS,
  getComponentModifiers,
  selectManeuver,
  selectNextAIState,
  stepEnemyAI,
} from './ai';
import {
  computeMissionScoreBonus,
  createDirectorState,
  evaluateMissionWaves,
  evaluateObjectiveGraph,
  sampleWeather,
} from './missionDirector';
import {
  REPLAY_MAX_FRAMES,
  REPLAY_RECORD_INTERVAL_SEC,
  ReplayRecorder,
} from './replay';
import { createSeededRng, getMissionById, MISSIONS } from './missions';
import { computeEffectiveStats, computeMedal, createDefaultProfile, migrateProfile } from './profile';
import type {
  FlareEntity,
  InputFrame,
  MissileEntity,
  MissionDef,
  MissionRuntimeObjective,
  StructureEntity,
} from './types';

const neutralInput: InputFrame = {
  roll: 0,
  pitch: 0,
  yaw: 0,
  throttle: 0.72,
  afterburner: false,
  fireCannon: false,
  fireMissile: false,
  fireIon: false,
  deployFlare: false,
  shieldBurst: false,
  cycleTarget: false,
  brake: false,
  wingmanCommand: null,
};

const defaultAssists = {
  coordinatedTurn: true,
  autoLevel: true,
  aimAssist: true,
  rudderTrim: 0,
  stallProtect: true,
};

function makeTestMissile(overrides: Partial<MissileEntity> = {}): MissileEntity {
  return {
    active: true,
    id: 1,
    ownerId: 'enemy',
    friendly: false,
    position: { x: 0, y: 500, z: 0 },
    prevPosition: { x: 0, y: 500, z: 0 },
    velocity: { x: 0, y: 0, z: -220 },
    quaternion: { x: 0, y: 0, z: 0, w: 1 },
    prevQuaternion: { x: 0, y: 0, z: 0, w: 1 },
    speed: 220,
    maxSpeed: 360,
    boostTime: 0.65,
    turnRate: 3.1,
    navConstant: 3.8,
    targetId: 'player',
    prevLosDir: null,
    spoofedByFlareId: null,
    checkedFlareIds: [],
    damage: 25,
    life: 0,
    maxLife: 6,
    seekerRange: 1800,
    seekerFovCos: 0.2,
    proximityRadius: 12,
    trailTimer: 0,
    missed: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 1. Aerodynamic Flight Model
// ---------------------------------------------------------------------------

test('air density drops with altitude and honors weather density multiplier', () => {
  const seaLevel = computeAirDensity(0, 1.0);
  const midAlt = computeAirDensity(1000, 1.0);
  const highAlt = computeAirDensity(2400, 0.88);
  assert.ok(seaLevel > midAlt, 'Higher altitude must have lower air density');
  assert.ok(midAlt > highAlt, 'High-altitude orbital lift zone must be thinner');
  assert.ok(highAlt > 0.2, 'Air density must remain safely positive');
});

test('lift coefficient rises linearly then falls off in aerodynamic stall', () => {
  const lowAoa = computeLiftCoefficient((4 * Math.PI) / 180, DEFAULT_FLIGHT_PARAMS);
  const peakAoa = computeLiftCoefficient((15 * Math.PI) / 180, DEFAULT_FLIGHT_PARAMS);
  const deepStall = computeLiftCoefficient((30 * Math.PI) / 180, DEFAULT_FLIGHT_PARAMS);
  assert.ok(peakAoa.cl > lowAoa.cl, 'Lift should rise toward critical AoA');
  assert.equal(lowAoa.stallFactor, 0);
  assert.ok(deepStall.stallFactor > 0.3, 'Beyond critical AoA should engage stall separation');
  assert.ok(deepStall.cl < peakAoa.cl, 'Stalled wing must lose lift past peak AoA');
});

test('drag coefficient models parasite, induced, airbrake, and wave drag', () => {
  const cruise = computeDragCoefficient(0.25, 0, 140, false, DEFAULT_FLIGHT_PARAMS);
  const highLift = computeDragCoefficient(1.0, 0, 140, false, DEFAULT_FLIGHT_PARAMS);
  const braked = computeDragCoefficient(0.25, 0, 140, true, DEFAULT_FLIGHT_PARAMS);
  const overspeed = computeDragCoefficient(0.25, 0, DEFAULT_FLIGHT_PARAMS.overspeedDragStart + 90, false, DEFAULT_FLIGHT_PARAMS);
  assert.ok(highLift > cruise, 'Induced drag must rise with CL^2');
  assert.ok(braked > cruise + 0.2, 'Airbrake must add substantial drag');
  assert.ok(overspeed > cruise, 'Overspeed wave drag must increase above drag start');
});

test('flight model accelerates under afterburner and respects maxSpeed', () => {
  let state = createInitialAircraftState(600, 140);
  const startSpeed = state.airspeed;
  for (let i = 0; i < 360; i++) {
    state = stepFlightPhysics(state, { ...neutralInput, throttle: 1.2, afterburner: true }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(state.airspeed > startSpeed + 50, 'Afterburner should increase airspeed noticeably');
  assert.ok(state.airspeed <= DEFAULT_FLIGHT_PARAMS.maxSpeed + 0.01, 'Airspeed must stay capped at maxSpeed');
  assert.equal(state.overspeed, true, 'High speed should trigger overspeed flag');
});

test('flight model detects stall under heavy airbrake at low throttle and recovers under power', () => {
  let state = createInitialAircraftState(650, 75);
  for (let i = 0; i < 300; i++) {
    state = stepFlightPhysics(state, { ...neutralInput, throttle: 0.0, brake: true }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(state.airspeed < DEFAULT_FLIGHT_PARAMS.stallSpeed, `Expected stall below ${DEFAULT_FLIGHT_PARAMS.stallSpeed}, got ${state.airspeed}`);
  assert.equal(state.stalling, true);

  for (let i = 0; i < 360; i++) {
    state = stepFlightPhysics(state, { ...neutralInput, throttle: 1.0, afterburner: true, brake: false }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.equal(state.stalling, false, 'Full throttle should recover from stall');
  assert.ok(state.airspeed > DEFAULT_FLIGHT_PARAMS.stallSpeed + 30);
});

test('flight model banking induces coordinated heading turn, altitude floor, and deterministic replay', () => {
  let state = createInitialAircraftState(600, 145);
  const startHeading = state.headingDeg;
  for (let i = 0; i < 36; i++) {
    state = stepFlightPhysics(state, { ...neutralInput, roll: 0.75 }, { ...defaultAssists, autoLevel: false }, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  for (let i = 0; i < 60; i++) {
    state = stepFlightPhysics(state, neutralInput, { ...defaultAssists, autoLevel: false }, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  const rawDiff = Math.abs(state.headingDeg - startHeading);
  const wrappedDiff = Math.min(rawDiff, 360 - rawDiff);
  assert.ok(wrappedDiff > 10, `Expected coordinated turn heading change > 10 deg, got ${wrappedDiff.toFixed(1)}`);

  // Climbing trades speed for altitude (energy retention)
  const levelStart = createInitialAircraftState(600, 180);
  let climbState = levelStart;
  for (let i = 0; i < 120; i++) {
    climbState = stepFlightPhysics(climbState, { ...neutralInput, throttle: 0.7, pitch: 0.75 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(climbState.altitude > levelStart.altitude + 20, 'Pitching up should gain altitude');
  assert.ok(climbState.airspeed < levelStart.airspeed, 'Climbing at moderate throttle should bleed airspeed');

  // Identical inputs produce identical state (determinism)
  let detA = createInitialAircraftState(600, 145);
  let detB = createInitialAircraftState(600, 145);
  for (let i = 0; i < 90; i++) {
    const inp = { ...neutralInput, roll: i < 30 ? 0.5 : -0.2, pitch: 0.25 };
    detA = stepFlightPhysics(detA, inp, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60, NEUTRAL_WEATHER);
    detB = stepFlightPhysics(detB, inp, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60, NEUTRAL_WEATHER);
  }
  assert.deepEqual(detA.position, detB.position);
  assert.deepEqual(detA.quaternion, detB.quaternion);

  let diving = createInitialAircraftState(140, 130);
  for (let i = 0; i < 180; i++) {
    diving = stepFlightPhysics(diving, { ...neutralInput, pitch: -1 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(diving.altitude >= DEFAULT_FLIGHT_PARAMS.minAltitude, 'Altitude floor must prevent diving below cloud deck');
});

test('dead zone filters small stick drift and rescales full range', () => {
  assert.equal(applyDeadZone(0.05, 0.1), 0);
  assert.equal(applyDeadZone(-0.09, 0.1), 0);
  assert.ok(Math.abs(applyDeadZone(1, 0.1) - 1) < 1e-6);
  assert.ok(Math.abs(applyDeadZone(-1, 0.1) + 1) < 1e-6);
});

// ---------------------------------------------------------------------------
// 2. Weapons, Pro-Nav Missiles, Flares & RWR
// ---------------------------------------------------------------------------

test('ballistic lead solver predicts ahead of moving target', () => {
  const lead = computeLeadPoint({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -500 }, { x: 100, y: 0, z: 0 }, 500);
  assert.ok(lead.x > 80 && lead.x < 140, `Expected positive lead X (~100), got ${lead.x}`);
});

test('RWR bearing reports forward 0 deg, right 90 deg, aft 180 deg, left 270 deg', () => {
  const origin = { x: 0, y: 500, z: 0 };
  const identityQ = { x: 0, y: 0, z: 0, w: 1 };
  assert.ok(Math.abs(computeRwrBearingDeg(origin, identityQ, { x: 0, y: 500, z: -500 })) < 0.5);
  assert.ok(Math.abs(computeRwrBearingDeg(origin, identityQ, { x: 500, y: 500, z: 0 }) - 90) < 0.5);
  assert.ok(Math.abs(computeRwrBearingDeg(origin, identityQ, { x: 0, y: 500, z: 500 }) - 180) < 0.5);
  assert.ok(Math.abs(computeRwrBearingDeg(origin, identityQ, { x: -500, y: 500, z: 0 }) - 270) < 0.5);
});

test('missile lock acquires inside cone and loses lock outside cone or when cloaked', () => {
  const ws = createInitialWeaponState(8, 6);
  for (let i = 0; i < 80; i++) {
    updateMissileLock(ws, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, 'e1', { x: 0, y: 0, z: -400 }, false, 1 / 60);
  }
  assert.equal(ws.lockStatus, 'locked');
  assert.equal(ws.lockProgress, 1);

  updateMissileLock(ws, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, 'e1', { x: 0, y: 0, z: -400 }, true, 0.35);
  assert.equal(ws.lockStatus, 'lost');

  updateWeaponCooldowns(ws, 1.0);
  assert.equal(ws.cannonOverheated, false);
});

test('Pro-Nav missile tracks crossing target and probabilistically spoofs onto flare', () => {
  const tracking = makeTestMissile({ targetId: 't1' });
  const targetPos = { x: 80, y: 500, z: -450 };
  const targetVel = { x: 45, y: 0, z: 0 };
  for (let i = 0; i < 20; i++) {
    stepMissileGuidance(tracking, targetPos, targetVel, [], 1 / 60, () => 0.99);
    targetPos.x += targetVel.x * (1 / 60);
  }
  assert.ok(tracking.velocity.x > 5, `Pro-Nav should turn toward crossing target, vx=${tracking.velocity.x}`);
  assert.ok(tracking.speed > 220, 'Boost phase should accelerate missile');

  const flare: FlareEntity = {
    active: true,
    id: 99,
    friendly: true,
    position: { x: 20, y: 500, z: -60 },
    velocity: { x: 0, y: 0, z: 0 },
    life: 0,
    maxLife: 4,
    heatSignature: 1,
  };
  const prob = evaluateFlareSpoofProbability({ x: 0, y: 500, z: 0 }, { x: 0, y: 0, z: -1 }, flare);
  assert.ok(prob > 0.35 && prob <= 0.88, `Expected strong spoof chance, got ${prob}`);

  const spoofed = makeTestMissile();
  stepMissileGuidance(spoofed, { x: 0, y: 500, z: -400 }, { x: 0, y: 0, z: 0 }, [flare], 1 / 60, () => 0.01);
  assert.equal(spoofed.spoofedByFlareId, 99, 'Low RNG roll inside flare range should spoof missile');
  assert.equal(spoofed.targetId, null);

  const resisted = makeTestMissile();
  stepMissileGuidance(resisted, { x: 0, y: 500, z: -400 }, { x: 0, y: 0, z: 0 }, [flare], 1 / 60, () => 0.99);
  assert.equal(resisted.spoofedByFlareId, null, 'High RNG roll should resist single flare decoy');
});

// ---------------------------------------------------------------------------
// 3. Swept Collisions, Rotated Component Hitboxes & Oriented Gates
// ---------------------------------------------------------------------------

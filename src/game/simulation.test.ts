import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDeadZone,
  computeAirDensity,
  computeArenaTurnback,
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
  findNearestLiveComponentWithin,
  getComponentWorldPosition,
  intersectSegmentAABB,
  segmentPointDistanceSq,
  splitComponentAndHullDamage,
  testSweptComponentHit,
  testSweptComponentOBBHit,
} from './collision';
import {
  computeGunInterceptTime,
  computeLeadPoint,
  computeRwrBearingDeg,
  createInitialWeaponState,
  evaluateFlareSpoofProbability,
  stepMissileGuidance,
  updateMissileLock,
  updateWeaponCooldowns,
} from './weapons';
import {
  ARENA_GOAL_MARGIN,
  assignAttackTokens,
  clampGoalToArena,
  createEnemyEntity,
  ENEMY_ARENA_RADIUS,
  ENEMY_SPECS,
  getComponentModifiers,
  selectManeuver,
  selectNextAIState,
  stepEnemyAI,
} from './ai';
import {
  computeFormationOffset,
  computeKillChain,
  computeMissionScoreBonus,
  createDirectorState,
  KILL_CHAIN_WINDOW_SEC,
  evaluateMissionWaves,
  evaluateObjectiveGraph,
  sampleWeather,
} from './missionDirector';
import {
  computeReplayKoTumble,
  REPLAY_KO_TUMBLE_SEC,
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
  for (let i = 0; i < 120; i++) {
    state = stepFlightPhysics(state, { ...neutralInput, throttle: 1.0 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(state.overspeed === false, 'Military power should settle below the afterburner overspeed band');
  const milSpeed = state.airspeed;
  for (let i = 0; i < 900; i++) {
    state = stepFlightPhysics(state, { ...neutralInput, throttle: 1.2, afterburner: true }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(state.airspeed > startSpeed + 50, 'Afterburner should increase airspeed noticeably');
  assert.ok(state.airspeed > milSpeed + 15, 'Afterburner must be meaningfully faster than military power');
  assert.ok(state.airspeed <= DEFAULT_FLIGHT_PARAMS.maxSpeed + 0.01, 'Airspeed must stay capped at maxSpeed');
  assert.equal(state.overspeed, true, 'High speed should trigger overspeed flag');
});

test('throttle commands distinct steady level speeds', () => {
  const settle = (throttle: number, afterburner = false) => {
    let s = createInitialAircraftState(580, 200);
    for (let i = 0; i < 60 * 26; i++) {
      s = stepFlightPhysics(s, { ...neutralInput, throttle, afterburner }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
    }
    return s.airspeed;
  };
  const low = settle(0.45);
  const cruise = settle(0.68);
  const mil = settle(1.0);
  const ab = settle(1.2, true);
  assert.ok(low < cruise - 25, `0.45 throttle (${low.toFixed(0)}) should be clearly slower than 0.68 (${cruise.toFixed(0)})`);
  assert.ok(cruise < mil - 25, `0.68 throttle (${cruise.toFixed(0)}) should be clearly slower than mil power (${mil.toFixed(0)})`);
  assert.ok(mil < ab - 15, `Afterburner (${ab.toFixed(0)}) should top military power (${mil.toFixed(0)})`);
  assert.ok(cruise > 190 && cruise < 250, `Default 0.68 throttle should cruise near 220 m/s, got ${cruise.toFixed(0)}`);
});

test('assisted banking holds a bank angle and auto-levels back to wings level', () => {
  // Hold the roll stick: bank settles near 78 deg instead of rolling past the knife edge
  let banked = createInitialAircraftState(580, 220);
  for (let i = 0; i < 90; i++) {
    banked = stepFlightPhysics(banked, { ...neutralInput, throttle: 1.0, roll: 1 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(Math.abs(banked.rollDeg) > 65 && Math.abs(banked.rollDeg) < 90, `Assisted bank should hold ~78 deg, got ${banked.rollDeg.toFixed(1)}`);
  // Heading must swing right: compass heading increases when turning right (north 0 -> east 90)
  assert.ok(banked.headingDeg > 20 && banked.headingDeg < 140, `Holding right bank should turn right, heading=${banked.headingDeg.toFixed(0)}`);

  // Release the stick: auto-level returns to wings level instead of rolling inverted
  for (let i = 0; i < 150; i++) {
    banked = stepFlightPhysics(banked, { ...neutralInput, throttle: 1.0 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(Math.abs(banked.rollDeg) < 8, `Auto-level should recover to wings level, got ${banked.rollDeg.toFixed(1)}`);

  // From an inverted attitude auto-level must still recover (old formula rolled away and stuck)
  let inverted = createInitialAircraftState(580, 220);
  // Roll to past the knife edge with the raw rate (auto-level disabled), then enable it
  for (let i = 0; i < 240 && !(inverted.rollDeg < -120 || inverted.rollDeg > 120); i++) {
    inverted = stepFlightPhysics(inverted, { ...neutralInput, throttle: 1.0, roll: 1 }, { ...defaultAssists, autoLevel: false }, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(inverted.rollDeg < -120 || inverted.rollDeg > 120, `Expected inverted attitude after a long roll, got ${inverted.rollDeg.toFixed(0)}`);
  for (let i = 0; i < 240; i++) {
    inverted = stepFlightPhysics(inverted, { ...neutralInput, throttle: 1.0 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(Math.abs(inverted.rollDeg) < 15, `Auto-level should recover from inverted, got ${inverted.rollDeg.toFixed(1)}`);
});

test('arena turnback steers a player flying straight out back toward the centre', () => {
  // Flying directly north and outward from (0, -4000): zero cross product used to leave the jet
  // flying straight out forever. It must now commit to a turn and come back inside the arena.
  let outbound = createInitialAircraftState(650, 220, 0, { x: 0, y: 650, z: -4000 });
  const startR = Math.hypot(outbound.position.x, outbound.position.z);
  let maxR = startR;
  for (let i = 0; i < 60 * 6; i++) {
    outbound = stepFlightPhysics(outbound, { ...neutralInput, throttle: 0.9 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
    maxR = Math.max(maxR, Math.hypot(outbound.position.x, outbound.position.z));
  }
  const endR = Math.hypot(outbound.position.x, outbound.position.z);
  assert.ok(endR < startR - 250, `Expected turnback toward centre, radius ${startR.toFixed(0)} -> ${endR.toFixed(0)}`);
  assert.ok(maxR < startR + 500, `Turnback should start promptly, overshoot was ${(maxR - startR).toFixed(0)} m`);
  assert.ok(outbound.airspeed > 140, `Turnback should not stall the jet, speed=${outbound.airspeed.toFixed(0)}`);

  // Inside the perimeter there is no assist at all
  const inside = computeArenaTurnback({ x: 100, y: 600, z: 100 }, { x: 0, y: 0, z: 1 }, DEFAULT_FLIGHT_PARAMS.arenaRadius);
  assert.equal(inside.urgency, 0);
  assert.equal(inside.yawErrorRad, 0);
  // North of the centre (centre is due north = heading 0), flying east (heading 90): turn left
  const northEast = computeArenaTurnback({ x: 0, y: 600, z: 4200 }, { x: 1, y: 0, z: 0 }, DEFAULT_FLIGHT_PARAMS.arenaRadius);
  assert.equal(northEast.urgency, 1);
  assert.ok(Math.abs(northEast.yawErrorRad + Math.PI / 2) < 1e-6, `expected a -90 deg heading change, got ${(northEast.yawErrorRad * 57.3).toFixed(1)}`);
  assert.equal(northEast.rotationSign, 1, 'a left-hand heading change is a positive rotation about +Y');

  // Flying straight out is ambiguous: it commits to a right-hand turn (negative Y rotation)
  const radial = computeArenaTurnback({ x: 4000, y: 600, z: 0 }, { x: 1, y: 0, z: 0 }, DEFAULT_FLIGHT_PARAMS.arenaRadius);
  assert.equal(radial.rotationSign, -1);
  assert.ok(radial.yawErrorRad > 0.5);
});

test('compass heading increases when turning right', () => {
  // Hold right bank for 1.2 s: heading must climb past 020, not drop into the 300s
  let s = createInitialAircraftState(580, 220);
  for (let i = 0; i < 72; i++) {
    s = stepFlightPhysics(s, { ...neutralInput, throttle: 1.0, roll: 1 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(s.headingDeg > 15 && s.headingDeg < 180, `Right bank should raise compass heading, got ${s.headingDeg.toFixed(1)}`);
  // RWR convention matches: a contact due east of a north-facing jet reads 90 deg
  assert.ok(Math.abs(computeRwrBearingDeg({ x: 0, y: 500, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 500, y: 500, z: 0 }) - 90) < 0.5);
});

test('banked pull turns hard inside the G limit instead of dumping lift in deep stall', () => {
  let s = createInitialAircraftState(580, 220);
  for (let i = 0; i < 21; i++) {
    s = stepFlightPhysics(s, { ...neutralInput, throttle: 1.0, roll: 1 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  const startHdg = s.headingDeg;
  let maxG = 0;
  for (let i = 0; i < 120; i++) {
    s = stepFlightPhysics(s, { ...neutralInput, throttle: 1.0, roll: 1, pitch: 1 }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
    maxG = Math.max(maxG, s.gLoad);
  }
  const wrap = (d: number) => ((d + 540) % 360) - 180;
  const turned = Math.abs(wrap(s.headingDeg - startHdg));
  assert.ok(turned > 55, `A 2 s banked pull should turn more than 55 deg, got ${turned.toFixed(0)}`);
  assert.ok(maxG > 10, `Banked pull should load up the wing, maxG=${maxG.toFixed(1)}`);
  assert.ok(maxG <= DEFAULT_FLIGHT_PARAMS.maxG + 0.6, `G load must stay inside the airframe limit, got ${maxG.toFixed(1)}`);
  assert.ok(Math.abs(s.aoaDeg) < DEFAULT_FLIGHT_PARAMS.stallAoADeg, `AoA limiter should keep AoA below stall, got ${s.aoaDeg.toFixed(1)}`);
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

test('swept segment collision and directional shield reduction work accurately', () => {
  const dSq = segmentPointDistanceSq({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -100 }, { x: 3, y: 0, z: -50 });
  assert.ok(Math.abs(dSq - 9) < 1e-4);

  const frontHit = applyDirectionalDamage(
    { hp: 100, shield: 100, shieldFrontBonus: 0.5, position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 } },
    { x: 0, y: 0, z: -200 },
    40,
    1.0
  );
  assert.equal(frontHit.absorbedByFrontArc, true);
  assert.equal(frontHit.shieldDamage, 20);

  const rearHit = applyDirectionalDamage(
    { hp: 100, shield: 100, shieldFrontBonus: 0.5, position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 } },
    { x: 0, y: 0, z: 200 },
    40,
    1.0
  );
  assert.equal(rearHit.absorbedByFrontArc, false);
  assert.equal(rearHit.shieldDamage, 40);
});

test('swept rotated component hit test follows boss quaternion orientation', () => {
  const boss = createEnemyEntity('b1', 'ARCHON-1', 'boss_archon', { x: 0, y: 600, z: -500 });
  // Rotate boss 90 deg around Y axis
  const s = Math.sin(Math.PI / 4);
  const c = Math.cos(Math.PI / 4);
  boss.quaternion = { x: 0, y: s, z: 0, w: c };
  const targetComp = boss.components[0];
  const worldPos = getComponentWorldPosition(boss.position, boss.quaternion, targetComp.offset);
  const hit = testSweptComponentHit(
    { x: worldPos.x, y: worldPos.y, z: worldPos.z + 25 },
    { x: worldPos.x, y: worldPos.y, z: worldPos.z - 25 },
    2,
    boss
  );
  assert.equal(hit?.id, targetComp.id, 'Swept test should strike rotated component world position');
});

test('proximity-fused missiles resolve to the nearest live sub-system and bleed reduced hull damage', () => {
  const boss = createEnemyEntity('b9', 'ARCHON-9', 'boss_archon', { x: 0, y: 700, z: 0 });
  const gen = boss.components[0];
  const genPos = getComponentWorldPosition(boss.position, boss.quaternion, gen.offset);

  // Warhead detonating 24 m from the generator centre (inside 15 m proximity + 15 m hitbox)
  const blastNearGen = { x: genPos.x, y: genPos.y, z: genPos.z + 24 };
  assert.equal(
    findNearestLiveComponentWithin(boss, blastNearGen, 15)?.id,
    gen.id,
    'Missile fuse inside proximity + hitbox radius must resolve to the generator'
  );

  // A blast 59 m from the boss centre (radius 44 + proximity 15) still reaches the side generator,
  // which is what a head-on missile detonation near the hull looks like.
  const headOnDetonation = { x: genPos.x, y: genPos.y, z: genPos.z + 59 - 34 };
  assert.equal(findNearestLiveComponentWithin(boss, headOnDetonation, 15)?.id, gen.id);

  // A blast at the boss centre resolves to the dorsal relay mounted 14 m above the spine
  assert.equal(findNearestLiveComponentWithin(boss, boss.position, 15)?.id, `${boss.id}_core`);

  // A blast 80 m below the hull is outside every sub-system's proximity + hitbox radius
  assert.equal(
    findNearestLiveComponentWithin(boss, { x: 0, y: boss.position.y - 80, z: 0 }, 15),
    null
  );

  // Destroyed generators no longer absorb blasts
  gen.destroyed = true;
  assert.equal(findNearestLiveComponentWithin(boss, blastNearGen, 15), null);

  // Damage split: component hits deal most damage to the sub-system and only bleed 40% to hull
  const compHit = splitComponentAndHullDamage(100, true);
  assert.ok(Math.abs(compHit.componentDamage - 90) < 1e-6);
  assert.ok(Math.abs(compHit.hullDamage - 40) < 1e-6);
  assert.deepEqual(splitComponentAndHullDamage(100, false), { componentDamage: 0, hullDamage: 100 });
});

test('oriented gate crossing enforces forward direction and aperture bounds', () => {
  const gate: Pick<StructureEntity, 'position' | 'normal' | 'radius'> = {
    position: { x: 0, y: 500, z: -1000 },
    normal: { x: 0, y: 0, z: 1 },
    radius: 60,
  };
  const forwardPass = checkOrientedGateCrossing(
    { x: 10, y: 505, z: -960 },
    { x: 10, y: 505, z: -1040 },
    gate,
    8
  );
  assert.equal(forwardPass.crossed, true);
  assert.equal(forwardPass.wrongDirection, false);

  const reversePass = checkOrientedGateCrossing(
    { x: 0, y: 500, z: -1040 },
    { x: 0, y: 500, z: -960 },
    gate,
    8
  );
  assert.equal(reversePass.crossed, false);
  assert.equal(reversePass.wrongDirection, true);

  const missOutside = checkOrientedGateCrossing(
    { x: 120, y: 500, z: -960 },
    { x: 120, y: 500, z: -1040 },
    gate,
    8
  );
  assert.equal(missOutside.crossed, false);
  assert.equal(missOutside.wrongDirection, false);
});

// ---------------------------------------------------------------------------
// 4. Tactical AI, Archon-IX Components & Wingman Commands
// ---------------------------------------------------------------------------

test('AI token pooling, BFM maneuvers, sensor memory, and boss component effects work', () => {
  const scout = createEnemyEntity('s1', 'VSP-1', 'scout', { x: 0, y: 600, z: -300 });
  const interceptor = createEnemyEntity('i1', 'KST-1', 'interceptor', { x: 200, y: 600, z: -300 });
  const boss = createEnemyEntity('b1', 'ARCHON-1', 'boss_archon', { x: 0, y: 700, z: -900 });

  assignAttackTokens([scout, interceptor, boss], 2);
  assert.equal(boss.hasAttackToken, true, 'Boss should receive priority attack token');
  const tokensUsed = [scout, interceptor, boss].filter((e) => e.hasAttackToken).length;
  assert.equal(tokensUsed, 2, 'Token cap must hold');

  // Component destruction measurably weakens Archon-IX
  const baseMods = getComponentModifiers(boss);
  boss.components.filter((c) => c.effect === 'shield_regen').forEach((c) => {
    c.destroyed = true;
  });
  boss.components.filter((c) => c.effect === 'fire_rate').forEach((c) => {
    c.destroyed = true;
  });
  const damagedMods = getComponentModifiers(boss);
  assert.equal(damagedMods.shieldRegenRate, 0, 'Destroying shield generators must stop regen');
  assert.ok(damagedMods.fireRateMult > baseMods.fireRateMult, 'Destroying power relay must slow fire cadence');

  // BFM maneuver selection
  assert.equal(selectManeuver(interceptor, 200, 0, 0, true), 'missile_evade');
  const wingman = createEnemyEntity('w1', 'VIPER-2', 'interceptor', { x: -80, y: 600, z: 0 }, 1.0, 0, true);
  assert.equal(selectManeuver(wingman, 600, 0, 0, false, 'regroup'), 'formation');

  scout.hp = scout.maxHp * 0.1;
  scout.stateTimer = 0;
  assert.equal(selectNextAIState(scout, 400, 1), 'retreat');

  // Boss advances to phase 2 when HP crosses 68% while a generator survives
  const bossPhaseCheck = createEnemyEntity('b2', 'ARCHON-2', 'boss_archon', { x: 0, y: 700, z: -900 });
  bossPhaseCheck.hp = bossPhaseCheck.maxHp * 0.6;
  const p2Decision = stepEnemyAI(bossPhaseCheck, { x: 0, y: 600, z: 0 }, { x: 0, y: 0, z: 0 }, [bossPhaseCheck], 1 / 60, 1.0, {
    ionInterference: 0.2,
  });
  assert.equal(p2Decision.bossPhaseChanged, true);
  assert.equal(bossPhaseCheck.bossPhase, 2);

  // Destroying all 3 generators escalates Archon-IX directly to phase 3
  const decision = stepEnemyAI(boss, { x: 0, y: 600, z: 0 }, { x: 0, y: 0, z: 0 }, [boss], 1 / 60, 1.0, {
    ionInterference: 0.2,
  });
  assert.equal(decision.bossPhaseChanged, true);
  assert.equal(boss.bossPhase, 3);
  assert.equal(boss.components.length, 3);
  assert.ok(boss.trackQuality >= 0 && boss.trackQuality <= 1);
  const fwd = getAircraftForward(boss.quaternion);
  assert.ok(Number.isFinite(fwd.x) && Number.isFinite(fwd.y) && Number.isFinite(fwd.z));
});

// ---------------------------------------------------------------------------
// 5. Mission Director, Objective Graph & Weather Sampling
// ---------------------------------------------------------------------------

test('mission director honors objective wave triggers, delays, dependency graph, and score bonuses', () => {
  const mission: MissionDef = {
    ...MISSIONS[0],
    waves: [
      {
        id: 'w_obj',
        trigger: 'objective',
        triggerValue: 1,
        triggerObjectiveId: 'o1',
        delaySec: 1.0,
        announcement: 'Reinforcements inbound',
        enemies: [],
      },
    ],
  };
  const director = createDirectorState();
  const objectives: MissionRuntimeObjective[] = [
    { id: 'o1', title: 'Clear gates', description: 'Pass calibration gates', kind: 'pass_gates', targetValue: 2, optional: false, progress: 0, completed: false, failed: false, unlocked: true },
    { id: 'o2', title: 'Extract', description: 'Reach extraction gate', kind: 'extract', targetValue: 1, optional: false, dependsOn: ['o1'], progress: 0, completed: false, failed: false, unlocked: false },
  ];

  // Before o1 completes, wave doesn't trigger and o2 stays locked
  let spawned = evaluateMissionWaves(mission, director, 0, 0, objectives, 0.5);
  assert.equal(spawned.length, 0);
  evaluateObjectiveGraph(objectives, 1, 0, [], false, false, false);
  assert.equal(objectives[1].unlocked, false);

  // Once o1 completes, wave enters delay timer and o2 unlocks
  evaluateObjectiveGraph(objectives, 2, 0, [], false, false, false);
  assert.equal(objectives[0].completed, true);
  assert.equal(objectives[1].unlocked, true);

  spawned = evaluateMissionWaves(mission, director, 1, 0, objectives, 0.5);
  assert.equal(spawned.length, 0, 'Wave should wait for delaySec');
  spawned = evaluateMissionWaves(mission, director, 2, 0, objectives, 1.1);
  assert.equal(spawned.length, 1, 'Wave should fire once delay expires');
  assert.equal(spawned[0].id, 'w_obj');

  const bonus = computeMissionScoreBonus({
    shotsFired: 100,
    shotsHit: 50,
    missileKills: 3,
    evasionScore: 180,
    damageTaken: 20,
    clearTimeSec: 120,
    parTimeSec: 200,
    optionalCompleted: 1,
    victory: true,
  });
  assert.ok(bonus > 1000, `Expected substantial bonus, got ${bonus}`);
  assert.equal(
    computeMissionScoreBonus({
      shotsFired: 100,
      shotsHit: 100,
      missileKills: 5,
      evasionScore: 500,
      damageTaken: 0,
      clearTimeSec: 50,
      parTimeSec: 200,
      optionalCompleted: 1,
      victory: false,
    }),
    0,
    'Defeat should award zero completion bonus'
  );
});

test('weather sampling differentiates mission environments and ion cloud hazards', () => {
  const redline = sampleWeather('redline', { x: 0, y: 600, z: 0 }, [], 10);
  const cloudbreakLow = sampleWeather('cloudbreak', { x: 0, y: 200, z: 0 }, [], 10);
  const blackZenith = sampleWeather('black_zenith', { x: 0, y: 900, z: 0 }, [], 10);
  assert.ok(cloudbreakLow.inCloud && cloudbreakLow.visibilityMult < redline.visibilityMult);
  assert.ok(blackZenith.airDensityMult < redline.airDensityMult);

  const insideIon = sampleWeather(
    'ion_divide',
    { x: 0, y: 500, z: 0 },
    [
      {
        id: 'hz1',
        kind: 'ion_cloud',
        position: { x: 0, y: 500, z: 0 },
        radius: 260,
        height: 400,
        pulseTimer: 4,
        telegraphTimer: 0,
        activeFlash: 0,
        damagePerSec: 6,
      },
    ],
    10
  );
  assert.ok(insideIon.ionInterference > 0.6, 'Inside ion cloud should induce heavy sensor interference');
});

// ---------------------------------------------------------------------------
// 6. Replay Ring Buffer & Interpolation
// ---------------------------------------------------------------------------

test('ReplayRecorder bounds frame memory, trims old events, and interpolates poses', () => {
  const rec = new ReplayRecorder();
  rec.recordEvent(0.05, 'kill', 'Early Kill');
  for (let i = 0; i < REPLAY_MAX_FRAMES + 40; i++) {
    const t = i * REPLAY_RECORD_INTERVAL_SEC;
    rec.maybeRecordFrame(REPLAY_RECORD_INTERVAL_SEC + 0.0001, () => ({
      timeSec: t,
      playerPos: { x: i * 10, y: 500, z: 0 },
      playerQuat: { x: 0, y: 0, z: 0, w: 1 },
      afterburner: false,
      rollInput: 0,
      pitchInput: 0,
      yawInput: 0,
      throttle: 0.7,
      hullRatio: 1,
      shieldRatio: 1,
      enemies: [],
      missiles: [],
      projectiles: [],
      structures: [],
    }));
  }
  assert.equal(rec.getFrameCount(), REPLAY_MAX_FRAMES, 'Ring buffer must cap frames');
  assert.equal(rec.getUiState().events.length, 0, 'Events older than earliest buffered frame should be trimmed');

  const midTime = (rec.getStartTime() + rec.getEndTime()) * 0.5;
  const sampled = rec.sampleInterpolated(midTime);
  assert.ok(sampled && sampled.playerPos.x > 0, 'Interpolated sample should return blended position');

  rec.setScrubNormalized(0.5);
  assert.ok(Math.abs(rec.playheadSec - midTime) < 0.01);
});

// ---------------------------------------------------------------------------
// 7. Campaign Seeds & Profile Migration
// ---------------------------------------------------------------------------

test('campaign defines five complete seeded operations and valid medal thresholds', () => {
  assert.equal(MISSIONS.length, 5);
  const ids = MISSIONS.map((m) => m.id);
  assert.deepEqual(ids, ['redline', 'cloudbreak', 'ion_divide', 'black_zenith', 'gauntlet']);
  const rngA = createSeededRng(104729);
  const rngB = createSeededRng(104729);
  assert.equal(rngA(), rngB(), 'Seeded RNG must be reproducible');
  const redlineT = MISSIONS[0].medalThresholds;
  assert.equal(computeMedal(true, redlineT.goldScore + 50, redlineT), 'gold');
  assert.equal(computeMedal(true, redlineT.silverScore + 50, redlineT), 'silver');
  assert.equal(computeMedal(true, 100, redlineT), 'bronze');
  assert.equal(computeMedal(false, redlineT.goldScore + 5000, redlineT), 'none');
});

test('profile save migration handles legacy v1, replay->orbit camera rename, and corrupt inputs', () => {
  const migrated = migrateProfile({
    callsign: 'ace-99',
    credits: 850,
    kills: 14,
    unlockedUpgrades: ['vector_nozzles', 'nonexistent_hack'],
    equippedUpgrades: { engines: 'vector_nozzles', airframe: 'nonexistent_hack' },
    settings: { sensitivity: 99, quality: 'ultra_fake', deadZone: -5, cameraMode: 'replay', controlOpacity: 2.5 },
  });
  assert.equal(migrated.schemaVersion, 2);
  assert.equal(migrated.callsign, 'ACE-99');
  assert.equal(migrated.totalKills, 14);
  assert.deepEqual(migrated.unlockedUpgrades, ['vector_nozzles']);
  assert.equal(migrated.equippedUpgrades.engines, 'vector_nozzles');
  assert.equal(migrated.equippedUpgrades.airframe, null);
  assert.equal(migrated.settings.sensitivity, 1.8);
  assert.equal(migrated.settings.deadZone, 0.02);
  assert.equal(migrated.settings.quality, 'balanced');
  assert.equal(migrated.settings.cameraMode, 'orbit');
  assert.ok(migrated.settings.controlOpacity <= 1.0 && migrated.settings.controlOpacity >= 0.4);

  const stats = computeEffectiveStats(migrated);
  assert.ok(stats.maxSpeedMult > 1.1 && stats.turnRateMult < 1.0, 'Upgrade trade-off must apply both buff and penalty');

  const corrupt = migrateProfile('invalid');
  assert.equal(corrupt.schemaVersion, 2);
  assert.equal(corrupt.callsign, createDefaultProfile().callsign);
});

// ---------------------------------------------------------------------------
// 8. OVERDRIVE III: Shared Enemy Aero, Faithful Replay, All Missions & OBB
// ---------------------------------------------------------------------------

test('enemy archetypes have distinct shared aerodynamic specs, closure/aspect math, and turn energy loss', () => {
  const scout = createEnemyEntity('s1', 'VSP-1', 'scout', { x: 0, y: 600, z: -500 });
  const boss = createEnemyEntity('b1', 'ARCHON-1', 'boss_archon', { x: 0, y: 600, z: -500 });
  assert.ok(ENEMY_SPECS.scout.mass < ENEMY_SPECS.interceptor.mass, 'Scout should be lighter than interceptor');
  assert.ok(ENEMY_SPECS.interceptor.mass < ENEMY_SPECS.boss_archon.mass, 'Boss must be dramatically heavier');
  assert.ok(ENEMY_SPECS.scout.maxG > ENEMY_SPECS.lance.maxG, 'Scout should sustain higher G than lance');

  // Hard turning against a lateral target should bleed airspeed / energy and compute closure/aspect
  scout.speed = 165;
  scout.velocity = { x: 0, y: 0, z: -165 };
  const startSpeed = scout.speed;
  const startEnergy = scout.energy;
  for (let i = 0; i < 60; i++) {
    stepEnemyAI(scout, { x: 350, y: 640, z: -500 }, { x: 0, y: 0, z: 0 }, [scout], 1 / 60, i / 60, {
      targetHpRatio: 0.8,
      airDensityMult: 1.0,
    });
  }
  assert.ok(Number.isFinite(scout.closureRate), 'closureRate must be finite');
  assert.ok(scout.aspectAngleDeg >= 0 && scout.aspectAngleDeg <= 180, 'aspectAngleDeg must stay within [0, 180]');
  assert.ok(Math.abs(scout.sideslipDeg) < 90, 'sideslipDeg must stay bounded');
  assert.ok(scout.energy !== startEnergy || scout.speed !== startSpeed, 'Aerodynamic step must evolve energy/speed');

  // Boss reacts to thinner high-altitude air without NaN
  stepEnemyAI(boss, { x: 0, y: 900, z: 0 }, { x: 0, y: 0, z: -100 }, [boss], 1 / 60, 0.5, {
    targetHpRatio: 0.35,
    airDensityMult: 0.72,
  });
  assert.ok(Number.isFinite(boss.speed) && Number.isFinite(boss.velocity.x));

  // Real targetHpRatio informs retreat vs attack
  const hurt = createEnemyEntity('h1', 'H-1', 'interceptor', { x: 0, y: 600, z: -400 });
  hurt.hp = hurt.maxHp * 0.25;
  hurt.stateTimer = 0;
  hurt.hasAttackToken = true;
  assert.equal(selectNextAIState(hurt, 400, 1.0), 'attack', 'Damaged craft can press a healthy target with token');
  const wingman = createEnemyEntity('w2', 'VIPER-2', 'interceptor', { x: 0, y: 600, z: -400 }, 1.0, 0, true);
  assert.equal(selectManeuver(wingman, 180, 0, 0, false, 'regroup'), 'formation');
  assert.equal(selectManeuver(wingman, 450, 0, 0, false, 'attack_target'), 'lead_pursuit');
  assert.equal(selectManeuver(wingman, 700, 0, 0, false, 'defend_objective'), 'bracket');
  assert.equal(selectManeuver(wingman, 550, 0, 0, false, 'cover_me'), 'lead_pursuit');
});

test('faithful combat replay records and interpolates missiles, projectiles, destroyed boss components, and structures', () => {
  const rec = new ReplayRecorder();
  rec.recordEvent(0.0, 'missile_launch', 'MSL LAUNCH');
  rec.recordEvent(0.1, 'hit', 'PORT GEN');
  rec.recordEvent(0.2, 'kill', 'KESTREL-1');

  rec.maybeRecordFrame(REPLAY_RECORD_INTERVAL_SEC + 0.001, () => ({
    timeSec: 0.0,
    playerPos: { x: 0, y: 600, z: 0 },
    playerQuat: { x: 0, y: 0, z: 0, w: 1 },
    afterburner: true,
    rollInput: 0,
    pitchInput: 0.2,
    yawInput: 0.1,
    throttle: 1.0,
    hullRatio: 0.9,
    shieldRatio: 0.7,
    enemies: [
      {
        id: 'boss_1',
        archetype: 'boss_archon',
        isFriendly: false,
        pos: { x: 0, y: 650, z: -500 },
        quat: { x: 0, y: 0, z: 0, w: 1 },
        hpRatio: 0.7,
        shieldRatio: 0.5,
        cloakActive: false,
        bossPhase: 1,
        destroyedComponentIds: [],
        koTimer: 0,
      },
    ],
    missiles: [{ id: 11, friendly: true, pos: { x: 0, y: 600, z: -100 }, quat: { x: 0, y: 0, z: 0, w: 1 }, spoofed: false }],
    projectiles: [{ id: 21, kind: 'cannon', friendly: true, pos: { x: 0, y: 600, z: -150 }, vel: { x: 0, y: 0, z: -500 } }],
    structures: [{ id: 'st_1', destroyed: false, hpRatio: 1.0 }],
  }));

  rec.maybeRecordFrame(REPLAY_RECORD_INTERVAL_SEC + 0.001, () => ({
    timeSec: 0.2,
    playerPos: { x: 40, y: 610, z: -60 },
    playerQuat: { x: 0, y: 0, z: 0, w: 1 },
    afterburner: false,
    rollInput: 0.4,
    pitchInput: 0,
    yawInput: -0.1,
    throttle: 0.8,
    hullRatio: 0.8,
    shieldRatio: 0.4,
    enemies: [
      {
        id: 'boss_1',
        archetype: 'boss_archon',
        isFriendly: false,
        pos: { x: 20, y: 650, z: -540 },
        quat: { x: 0, y: 0, z: 0, w: 1 },
        hpRatio: 0.4,
        shieldRatio: 0.1,
        cloakActive: false,
        bossPhase: 2,
        destroyedComponentIds: ['archon_gen_l'],
        koTimer: 0,
      },
    ],
    missiles: [{ id: 11, friendly: true, pos: { x: 10, y: 620, z: -300 }, quat: { x: 0, y: 0, z: 0, w: 1 }, spoofed: true }],
    projectiles: [{ id: 21, kind: 'cannon', friendly: true, pos: { x: 0, y: 600, z: -250 }, vel: { x: 0, y: 0, z: -500 } }],
    structures: [{ id: 'st_1', destroyed: true, hpRatio: 0 }],
  }));

  const mid = rec.sampleInterpolated(0.12);
  assert.ok(mid, 'Interpolated frame should exist');
  assert.equal(mid.missiles.length, 1);
  assert.ok(mid.missiles[0].pos.z < -150 && mid.missiles[0].pos.z > -290, 'Missile position must interpolate smoothly');
  assert.equal(mid.missiles[0].spoofed, true);
  assert.ok(mid.projectiles[0].pos.z < -180 && mid.projectiles[0].pos.z > -240, 'Projectile position must interpolate');
  assert.equal(mid.enemies[0].bossPhase, 2);
  assert.deepEqual(mid.enemies[0].destroyedComponentIds, ['archon_gen_l']);
  assert.equal(mid.structures[0].destroyed, true);
  assert.equal(rec.getUiState().events.length, 3);
});

test('every operation can reach its kill targets and wave triggers from its own waves', () => {
  for (const mission of MISSIONS) {
    let hostileTotal = 0;
    let spawnedSoFar = 0;
    for (const wave of mission.waves) {
      if (wave.trigger === 'kills') {
        assert.ok(
          wave.triggerValue <= spawnedSoFar,
          `${mission.id}/${wave.id}: kill trigger ${wave.triggerValue} exceeds the ${spawnedSoFar} hostiles spawned by earlier waves`
        );
      }
      const hostiles = wave.enemies.filter((g) => !g.isFriendly).reduce((sum, g) => sum + g.count, 0);
      hostileTotal += hostiles;
      spawnedSoFar += hostiles;
    }
    for (const obj of mission.objectives) {
      if (obj.kind === 'destroy_count') {
        assert.ok(
          obj.targetValue <= hostileTotal,
          `${mission.id}/${obj.id}: target ${obj.targetValue} exceeds the ${hostileTotal} hostiles the mission spawns`
        );
      }
    }
    if (mission.id === 'gauntlet') {
      const primary = mission.objectives.find((o) => !o.optional && o.kind === 'destroy_count');
      assert.equal(primary?.targetValue, hostileTotal, 'Gauntlet clears exactly when the last hostile dies');
      assert.equal(mission.waves.length, 12, 'Gauntlet is a twelve-wave assault');
      assert.equal(hostileTotal, 43);
    }
    assert.ok(mission.waves.length >= 3, `${mission.id} needs at least three waves`);
  }
});

test('kill chain multiplies score by +50% per link up to x3', () => {
  assert.deepEqual(computeKillChain(200, 1), { multiplier: 1, bonus: 0, total: 200 });
  assert.deepEqual(computeKillChain(200, 2), { multiplier: 1.5, bonus: 100, total: 300 });
  assert.deepEqual(computeKillChain(200, 3), { multiplier: 2, bonus: 200, total: 400 });
  assert.deepEqual(computeKillChain(200, 5), { multiplier: 3, bonus: 400, total: 600 });
  assert.deepEqual(computeKillChain(200, 9), { multiplier: 3, bonus: 400, total: 600 });
  assert.ok(KILL_CHAIN_WINDOW_SEC >= 5, 'The chain window must be long enough to chain kills in a wave');
});

test('all five campaign operations enforce objective graphs, bossSpawned safety, and failure states', () => {
  // Mission 1: Redline (gates + kills + extraction dependency)
  const m1 = getMissionById('redline');
  const o1: MissionRuntimeObjective[] = m1.objectives.map((o) => ({
    ...o,
    progress: 0,
    completed: false,
    failed: false,
    unlocked: !o.dependsOn?.length,
  }));
  const r1Start = evaluateObjectiveGraph(o1, 0, 0, [], false, false, false);
  assert.equal(r1Start.allPrimaryComplete, false);
  assert.equal(o1.find((o) => o.kind === 'extract')?.unlocked, false, 'Extraction must remain locked before primaries');

  // Mission 2: Cloudbreak (defend platform failure)
  const m2 = getMissionById('cloudbreak');
  const o2: MissionRuntimeObjective[] = m2.objectives.map((o) => ({
    ...o,
    progress: 0,
    completed: false,
    failed: false,
    unlocked: !o.dependsOn?.length,
  }));
  const deadPlatform: StructureEntity = {
    id: 'p_solis',
    name: 'Solis Platform',
    kind: 'platform',
    position: { x: 0, y: 400, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    radius: 80,
    hp: 0,
    maxHp: 500,
    friendly: true,
    destroyed: true,
    active: true,
  };
  const r2Fail = evaluateObjectiveGraph(o2, 0, 0, [deadPlatform], false, false, false);
  assert.equal(r2Fail.anyPrimaryFailed, true, 'Destroying Solis platform must fail Cloudbreak');

  // Mission 3: Ion Divide (unspawned harvester must NOT falsely complete destroy_structure)
  const m3 = getMissionById('ion_divide');
  const o3: MissionRuntimeObjective[] = m3.objectives.map((o) => ({
    ...o,
    progress: 0,
    completed: false,
    failed: false,
    unlocked: !o.dependsOn?.length,
  }));
  const r3NoHarvester = evaluateObjectiveGraph(o3, 0, 10, [], false, false, false);
  assert.equal(r3NoHarvester.allPrimaryComplete, false, 'Missing harvester structure must never auto-complete objective');

  // Mission 4: Black Zenith (bossSpawned = false must NEVER falsely complete defeat_boss even if waves fired)
  const m4 = getMissionById('black_zenith');
  const o4: MissionRuntimeObjective[] = m4.objectives.map((o) => ({
    ...o,
    progress: 0,
    completed: false,
    failed: false,
    unlocked: !o.dependsOn?.length,
  }));
  evaluateObjectiveGraph(o4, 0, 8, [], false, false, false);
  const bossObj = o4.find((o) => o.kind === 'defeat_boss');
  assert.equal(bossObj?.completed, false, 'Boss objective must NOT complete when bossSpawned is false');
  evaluateObjectiveGraph(o4, 0, 8, [], true, false, false);
  assert.equal(bossObj?.completed, true, 'Boss objective should complete once boss spawned and defeated');
});

test('quaternion-rotated OBB slab test faithfully checks component silhouettes', () => {
  // Direct AABB slab check
  assert.ok(
    intersectSegmentAABB({ x: 0, y: 0, z: -20 }, { x: 0, y: 0, z: 20 }, { x: 0, y: 0, z: 0 }, { x: 5, y: 5, z: 5 }, 0) !== null
  );
  assert.equal(
    intersectSegmentAABB({ x: 12, y: 0, z: -20 }, { x: 12, y: 0, z: 20 }, { x: 0, y: 0, z: 0 }, { x: 5, y: 5, z: 5 }, 0),
    null
  );

  // Rotated Archon-IX component OBB check (miss outside rectangular wing housing, hit inside)
  const boss = createEnemyEntity('b_obb', 'ARCHON-OBB', 'boss_archon', { x: 0, y: 600, z: -500 });
  boss.quaternion = { x: 0, y: Math.sin(Math.PI / 4), z: 0, w: Math.cos(Math.PI / 4) };
  const gen = boss.components.find((c) => c.halfExtents);
  assert.ok(gen && gen.halfExtents, 'Boss generator must define OBB halfExtents');
  const worldPos = getComponentWorldPosition(boss.position, boss.quaternion, gen.offset);
  const hit = testSweptComponentOBBHit(
    { x: worldPos.x, y: worldPos.y, z: worldPos.z + 30 },
    { x: worldPos.x, y: worldPos.y, z: worldPos.z - 30 },
    0.5,
    boss.position,
    boss.quaternion,
    gen
  );
  assert.ok(hit !== null, 'Segment piercing rotated OBB center must register hit');
  const miss = testSweptComponentOBBHit(
    { x: worldPos.x, y: worldPos.y + (gen.halfExtents.y + 8), z: worldPos.z + 30 },
    { x: worldPos.x, y: worldPos.y + (gen.halfExtents.y + 8), z: worldPos.z - 30 },
    0.5,
    boss.position,
    boss.quaternion,
    gen
  );
  assert.equal(miss, null, 'Segment clearing rotated OBB upper face must miss');
});

test('enemy turnClBoost couples lift and induced drag consistently within maxCL bounds', () => {
  const levelScout = createEnemyEntity('s_lvl', 'LVL-1', 'scout', { x: 0, y: 600, z: -400 });
  levelScout.speed = 175;
  levelScout.velocity = { x: 0, y: 0, z: -175 };
  stepEnemyAI(levelScout, { x: 0, y: 600, z: -1200 }, { x: 0, y: 0, z: -160 }, [levelScout], 1 / 60, 0.5, {
    targetHpRatio: 1,
    airDensityMult: 1,
  });

  const hardTurnScout = createEnemyEntity('s_trn', 'TRN-1', 'scout', { x: 0, y: 600, z: -400 });
  hardTurnScout.speed = 175;
  hardTurnScout.velocity = { x: 0, y: 0, z: -175 };
  for (let i = 0; i < 45; i++) {
    stepEnemyAI(hardTurnScout, { x: 320, y: 660, z: -420 }, { x: 0, y: 0, z: 0 }, [hardTurnScout], 1 / 60, i / 60, {
      targetHpRatio: 1,
      airDensityMult: 1,
    });
  }

  assert.ok(Number.isFinite(hardTurnScout.speed) && hardTurnScout.speed > 0);
  assert.ok(Number.isFinite(hardTurnScout.aoaDeg) && Math.abs(hardTurnScout.aoaDeg) <= 40);
  // Hard sustained lateral turn should redirect velocity laterally via coupled lift without runaway speed gain
  assert.ok(Math.abs(hardTurnScout.velocity.x) > 10, `Expected lateral velocity from turning lift, got ${hardTurnScout.velocity.x}`);
  assert.ok(
    hardTurnScout.speed <= levelScout.speed + 25,
    `Hard turn must not produce unphysical free speed (turn=${hardTurnScout.speed.toFixed(1)}, level=${levelScout.speed.toFixed(1)})`
  );
});

test('hard-turning enemies carry real velocity inertia and stay within their speed envelope', () => {
  const turner = createEnemyEntity('t_in', 'TRN-3', 'interceptor', { x: 0, y: 600, z: -400 });
  let maxSideslip = 0;
  for (let i = 0; i < 240; i++) {
    stepEnemyAI(
      turner,
      { x: Math.cos(i / 20) * 300, y: 600, z: -400 + Math.sin(i / 20) * 300 },
      { x: 0, y: 0, z: 0 },
      [turner],
      1 / 60,
      i / 60,
      { targetHpRatio: 1, airDensityMult: 1 }
    );
    maxSideslip = Math.max(maxSideslip, Math.abs(turner.sideslipDeg));
  }
  // Cohesion no longer snaps velocity onto the nose every frame: a sustained turn carries visible lag
  assert.ok(maxSideslip > 5, `Expected velocity to lag the nose in a sustained turn, got ${maxSideslip.toFixed(1)} deg`);
  assert.ok(turner.speed >= turner.minSpeed - 2 && turner.speed <= turner.maxSpeed + 2);
});

test('replay KO tumble is reconstructed from the recorded koTimer', () => {
  assert.deepEqual(computeReplayKoTumble(0), { rollRad: 0, pitchRad: 0, sinkMeters: 0 });
  const fresh = computeReplayKoTumble(REPLAY_KO_TUMBLE_SEC);
  assert.ok(Math.abs(fresh.rollRad) < 1e-6, 'A freshly destroyed craft starts the tumble upright');
  const half = computeReplayKoTumble(REPLAY_KO_TUMBLE_SEC / 2);
  assert.ok(Math.abs(half.rollRad - 1.2) < 1e-6, `Mid-tumble roll should be half of max, got ${half.rollRad}`);
  const nearEnd = computeReplayKoTumble(0.001);
  assert.ok(nearEnd.rollRad > half.rollRad && nearEnd.sinkMeters > half.sinkMeters);
  assert.ok(nearEnd.rollRad <= 2.4 + 1e-6);
  // A timer longer than the standard KO duration never produces negative or excess tumble
  assert.ok(Math.abs(computeReplayKoTumble(1.1).rollRad) < 1e-6);
});

test('reaching the extraction gate completes the extract objective for the debrief', () => {
  const mission = getMissionById('redline');
  const objectives: MissionRuntimeObjective[] = mission.objectives.map((o) => ({
    ...o,
    progress: 0,
    completed: false,
    failed: false,
    unlocked: !o.dependsOn?.length,
  }));
  const rings = mission.objectives.find((o) => o.kind === 'pass_gates')?.targetValue ?? 0;
  const kills = mission.objectives.find((o) => !o.optional && o.kind === 'destroy_count')?.targetValue ?? 0;

  // Primaries done, gate not reached yet: extract objective is unlocked but incomplete
  const before = evaluateObjectiveGraph(objectives, rings, kills, [], false, false, false);
  assert.equal(before.allPrimaryComplete, false);
  const extractObj = objectives.find((o) => o.kind === 'extract');
  assert.ok(extractObj && extractObj.unlocked === true && extractObj.completed === false);

  // Gate reached (extracted = true) evaluated before the summary is built: all objectives complete
  const atGate = evaluateObjectiveGraph(objectives, rings, kills, [], false, false, true);
  assert.equal(extractObj.completed, true);
  assert.equal(atGate.allPrimaryComplete, true);
  const primaries = objectives.filter((o) => !o.optional);
  assert.equal(primaries.filter((o) => o.completed).length, primaries.length);
});

test('enemy gun lead solves the intercept and scales with track quality', () => {
  const shooter = { x: 0, y: 600, z: 0 };
  // Head-on target approaching at 360 m/s: closing speed 360 + 420, lead ~ d / (c + v)
  const headOn = computeGunInterceptTime(shooter, { x: 0, y: 600, z: 900 }, { x: 0, y: 0, z: -100 }, 420, 1);
  assert.ok(Math.abs(headOn - 900 / 520) < 1e-3, `Head-on intercept should be ~${(900 / 520).toFixed(3)}s, got ${headOn.toFixed(3)}`);
  // Crossing target needs much more lead than the flat distance / speed estimate
  const crossing = computeGunInterceptTime(shooter, { x: 0, y: 600, z: 300 }, { x: 226, y: 0, z: 0 }, 320, 1);
  const flat = 300 / 300; // placeholder to keep contrast explicit below
  const naive = 300 / 320;
  assert.ok(crossing > naive * 1.25, `Crossing intercept ${crossing.toFixed(2)}s must exceed flat estimate ${naive.toFixed(2)}s`);
  const analytic = 300 / Math.sqrt(320 * 320 - 226 * 226);
  assert.ok(Math.abs(crossing - analytic) < 0.02, `Expected ~${analytic.toFixed(2)}s, got ${crossing.toFixed(2)}`);
  // Poor track quality shortens the lead, and extreme range clamps at 3.2 s
  const poor = computeGunInterceptTime(shooter, { x: 0, y: 600, z: 300 }, { x: 226, y: 0, z: 0 }, 320, 0.25);
  assert.ok(poor < crossing && poor > crossing * 0.6);
  const extreme = computeGunInterceptTime(shooter, { x: 0, y: 600, z: 2400 }, { x: 0, y: 0, z: 0 }, 320, 1);
  assert.ok(Math.abs(extreme - 3.2) < 1e-6);
  assert.ok(flat > 0);
});

test('wave formation offsets fill a 2-D disc with an altitude layer instead of a line', () => {
  const offsets = [0, 0.7, 1.9, 3.3, 4.4, 5.6].map((a) => computeFormationOffset(a, 200));
  const lateral = offsets.map((o) => Number(o.lateral.toFixed(2)));
  const depth = offsets.map((o) => Number(o.depth.toFixed(2)));
  const vertical = offsets.map((o) => Number(o.vertical.toFixed(2)));
  assert.equal(new Set(lateral).size, lateral.length, 'Lateral offsets should be unique across angles');
  assert.equal(new Set(depth).size, depth.length, 'Depth offsets should vary, not collapse to a line');
  assert.ok(Math.max(...depth) - Math.min(...depth) > 100, 'Depth spread should be a real fraction of the radius');
  assert.ok(vertical.some((v) => Math.abs(v) > 20), 'Altitude layer should vary with formation angle');
  // Every offset stays within the spread radius on the horizontal plane
  offsets.forEach((o) => {
    const horizontal = Math.hypot(o.lateral, o.depth);
    assert.ok(horizontal <= 200 + 1e-6);
  });
});

test('arena boundary turns retreating enemies back toward the fight', () => {
  const clamped = clampGoalToArena({ x: 0, y: 600, z: -6000 });
  assert.ok(Math.abs(Math.hypot(clamped.x, clamped.z) - (ENEMY_ARENA_RADIUS - ARENA_GOAL_MARGIN)) < 1e-6);
  const inside = { x: 400, y: 600, z: -900 };
  assert.deepEqual(clampGoalToArena(inside), inside);

  // A damaged scout fleeing outward from the centre must curve back inside the arena
  const runner = createEnemyEntity('r1', 'VSP-9', 'scout', { x: 0, y: 600, z: -3250 });
  runner.hp = runner.maxHp * 0.1;
  runner.aiState = 'retreat';
  runner.maneuver = 'disengage';
  runner.maneuverTimer = 30;
  runner.stateTimer = 30;
  const startDist = Math.hypot(runner.position.x, runner.position.z);
  for (let i = 0; i < 900; i++) {
    stepEnemyAI(runner, { x: 0, y: 600, z: 0 }, { x: 0, y: 0, z: 0 }, [runner], 1 / 60, i / 60, {
      targetHpRatio: 1,
      airDensityMult: 1,
    });
  }
  const endDist = Math.hypot(runner.position.x, runner.position.z);
  assert.ok(endDist <= ENEMY_ARENA_RADIUS + 1, `Enemy must stay inside the arena, got ${endDist.toFixed(0)}`);
  assert.ok(endDist < startDist, `Retreating enemy must turn back inward (${startDist.toFixed(0)} -> ${endDist.toFixed(0)})`);
});


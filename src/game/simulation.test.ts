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
  segmentPointDistanceSq,
  testSweptComponentHit,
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
import { createSeededRng, MISSIONS } from './missions';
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
      throttle: 0.7,
      enemies: [],
      missiles: [],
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

test('campaign defines four complete seeded operations and valid medal thresholds', () => {
  assert.equal(MISSIONS.length, 4);
  const ids = MISSIONS.map((m) => m.id);
  assert.deepEqual(ids, ['redline', 'cloudbreak', 'ion_divide', 'black_zenith']);
  const rngA = createSeededRng(104729);
  const rngB = createSeededRng(104729);
  assert.equal(rngA(), rngB(), 'Seeded RNG must be reproducible');
  assert.equal(computeMedal(true, 2650, MISSIONS[0].medalThresholds), 'gold');
  assert.equal(computeMedal(true, 1700, MISSIONS[0].medalThresholds), 'silver');
  assert.equal(computeMedal(true, 600, MISSIONS[0].medalThresholds), 'bronze');
  assert.equal(computeMedal(false, 5000, MISSIONS[0].medalThresholds), 'none');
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

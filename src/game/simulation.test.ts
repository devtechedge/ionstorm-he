import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDeadZone,
  createInitialAircraftState,
  DEFAULT_FLIGHT_PARAMS,
  getAircraftForward,
  stepFlightPhysics,
} from './flight';
import {
  applyDirectionalDamage,
  computeLeadPoint,
  createInitialWeaponState,
  segmentPointDistanceSq,
  stepMissileGuidance,
  updateMissileLock,
  updateWeaponCooldowns,
} from './weapons';
import { assignAttackTokens, createEnemyEntity, selectNextAIState, stepEnemyAI } from './ai';
import { createSeededRng, MISSIONS } from './missions';
import { computeEffectiveStats, computeMedal, createDefaultProfile, migrateProfile } from './profile';
import type { FlareEntity, InputFrame, MissileEntity } from './types';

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
};

const defaultAssists = {
  coordinatedTurn: true,
  autoLevel: true,
  aimAssist: true,
  rudderTrim: 0,
  stallProtect: true,
};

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

test('flight model detects stall under heavy airbrake at low throttle', () => {
  let state = createInitialAircraftState(650, 75);
  for (let i = 0; i < 300; i++) {
    state = stepFlightPhysics(state, { ...neutralInput, throttle: 0.0, brake: true }, defaultAssists, DEFAULT_FLIGHT_PARAMS, 1 / 60);
  }
  assert.ok(state.airspeed < DEFAULT_FLIGHT_PARAMS.stallSpeed, `Expected stall below ${DEFAULT_FLIGHT_PARAMS.stallSpeed}, got ${state.airspeed}`);
  assert.equal(state.stalling, true);
});

test('flight model banking induces coordinated heading turn and respects altitude floor', () => {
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

test('ballistic lead solver predicts ahead of moving target', () => {
  const lead = computeLeadPoint({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -500 }, { x: 100, y: 0, z: 0 }, 500);
  assert.ok(lead.x > 80 && lead.x < 140, `Expected positive lead X (~100), got ${lead.x}`);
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

test('guided missile tracks target and can be spoofed by opposing flare decoy', () => {
  const missile: MissileEntity = {
    active: true,
    id: 1,
    ownerId: 'enemy',
    friendly: false,
    position: { x: 0, y: 500, z: 0 },
    velocity: { x: 0, y: 0, z: -200 },
    quaternion: { x: 0, y: 0, z: 0, w: 1 },
    speed: 200,
    maxSpeed: 300,
    turnRate: 2.5,
    targetId: 'player',
    spoofedByFlareId: null,
    damage: 25,
    life: 0,
    maxLife: 6,
    seekerFovCos: 0.2,
    proximityRadius: 12,
    trailTimer: 0,
  };
  const flares: FlareEntity[] = [
    {
      active: true,
      id: 99,
      friendly: true,
      position: { x: 40, y: 500, z: -70 },
      velocity: { x: 0, y: 0, z: 0 },
      life: 0,
      maxLife: 4,
      heatSignature: 1,
    },
  ];
  stepMissileGuidance(missile, { x: 0, y: 500, z: -400 }, { x: 0, y: 0, z: 0 }, flares, 1 / 60);
  assert.equal(missile.spoofedByFlareId, 99, 'Enemy missile should lock onto nearby friendly flare');
  assert.equal(missile.targetId, null);
});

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

test('AI token pooling, state transitions, and Archon-IX boss phases behave deterministically', () => {
  const scout = createEnemyEntity('s1', 'VSP-1', 'scout', { x: 0, y: 600, z: -300 });
  const interceptor = createEnemyEntity('i1', 'KST-1', 'interceptor', { x: 200, y: 600, z: -300 });
  const boss = createEnemyEntity('b1', 'ARCHON-1', 'boss_archon', { x: 0, y: 700, z: -900 });

  assignAttackTokens([scout, interceptor, boss], 2);
  assert.equal(boss.hasAttackToken, true, 'Boss should receive priority attack token');
  const tokensUsed = [scout, interceptor, boss].filter((e) => e.hasAttackToken).length;
  assert.equal(tokensUsed, 2, 'Token cap must hold');

  scout.hp = scout.maxHp * 0.1;
  scout.stateTimer = 0;
  assert.equal(selectNextAIState(scout, 400, 1), 'retreat');

  // Boss advances to phase 2 when HP crosses 68%
  boss.hp = boss.maxHp * 0.6;
  const decision = stepEnemyAI(boss, { x: 0, y: 600, z: 0 }, { x: 0, y: 0, z: 0 }, [boss], 1 / 60, 1.0);
  assert.equal(decision.bossPhaseChanged, true);
  assert.equal(boss.bossPhase, 2);
  assert.equal(boss.components.length, 3);
  const fwd = getAircraftForward(boss.quaternion);
  assert.ok(Number.isFinite(fwd.x) && Number.isFinite(fwd.y) && Number.isFinite(fwd.z));
});

test('campaign defines four complete seeded operations and valid medal thresholds', () => {
  assert.equal(MISSIONS.length, 4);
  const ids = MISSIONS.map((m) => m.id);
  assert.deepEqual(ids, ['redline', 'cloudbreak', 'ion_divide', 'black_zenith']);
  const rngA = createSeededRng(104729);
  const rngB = createSeededRng(104729);
  assert.equal(rngA(), rngB(), 'Seeded RNG must be reproducible');
  assert.equal(computeMedal(true, 2300, MISSIONS[0].medalThresholds), 'gold');
  assert.equal(computeMedal(true, 1500, MISSIONS[0].medalThresholds), 'silver');
  assert.equal(computeMedal(true, 600, MISSIONS[0].medalThresholds), 'bronze');
  assert.equal(computeMedal(false, 5000, MISSIONS[0].medalThresholds), 'none');
});

test('profile save migration handles legacy v1 and corrupt inputs safely', () => {
  const migrated = migrateProfile({
    callsign: 'ace-99',
    credits: 850,
    kills: 14,
    unlockedUpgrades: ['vector_nozzles', 'nonexistent_hack'],
    equippedUpgrades: { engines: 'vector_nozzles', airframe: 'nonexistent_hack' },
    settings: { sensitivity: 99, quality: 'ultra_fake', deadZone: -5 },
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

  const stats = computeEffectiveStats(migrated);
  assert.ok(stats.maxSpeedMult > 1.1 && stats.turnRateMult < 1.0, 'Upgrade trade-off must apply both buff and penalty');

  const corrupt = migrateProfile('invalid');
  assert.equal(corrupt.schemaVersion, 2);
  assert.equal(corrupt.callsign, createDefaultProfile().callsign);
});

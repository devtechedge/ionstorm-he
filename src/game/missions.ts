import { createSeededRng } from './rng';
import type { MissionDef, MissionId } from './types';

export { createSeededRng };

export const MISSIONS: MissionDef[] = [
  {
    id: 'redline',
    code: 'OP-01',
    title: 'Redline',
    sector: 'Veyra Approach Corridor',
    durationLabel: '8–12 min',
    briefing:
      'Run a high-altitude sortie above the amber cloud corridor. Thread three oriented relay gates from the approach side, intercept hostile recon flights using lead cannon and Pro-Nav missiles, and extract north.',
    threatLevel: 'Low',
    environmentMood: 'amber_dawn',
    seed: 104729,
    startingAltitude: 580,
    startingSpeed: 142,
    objectives: [
      {
        id: 'gates',
        title: 'Fly Calibration Rings',
        description: 'Thread 3 skyway relay gates in the valid northbound direction.',
        kind: 'pass_gates',
        targetValue: 3,
      },
      {
        id: 'drones',
        title: 'Eliminate Recon Flight',
        description: 'Down 5 hostile drones patrolling the corridor.',
        kind: 'destroy_count',
        targetValue: 5,
      },
      {
        id: 'extract',
        title: 'Reach Extraction Gate',
        description: 'Pass through the north extraction gate once primary objectives clear.',
        kind: 'extract',
        targetValue: 1,
        dependsOn: ['gates', 'drones'],
      },
      {
        id: 'bonus_aces',
        title: 'Bonus: Intercept Pursuit Wing',
        description: 'Destroy 7 or more hostiles during the sortie.',
        kind: 'destroy_count',
        targetValue: 7,
        optional: true,
      },
    ],
    structures: [
      { id: 'ring_1', name: 'Relay Ring Alpha', kind: 'relay_ring', position: { x: 0, y: 580, z: -120 }, normal: { x: 0, y: 0, z: 1 }, radius: 56, hp: 9999, maxHp: 9999, friendly: true },
      { id: 'ring_2', name: 'Relay Ring Bravo', kind: 'relay_ring', position: { x: 165, y: 625, z: -640 }, normal: { x: 0, y: 0, z: 1 }, radius: 56, hp: 9999, maxHp: 9999, friendly: true },
      { id: 'ring_3', name: 'Relay Ring Charlie', kind: 'relay_ring', position: { x: -110, y: 565, z: -1160 }, normal: { x: 0, y: 0, z: 1 }, radius: 56, hp: 9999, maxHp: 9999, friendly: true },
      { id: 'extract_01', name: 'Extraction Gate North', kind: 'extraction_gate', position: { x: 0, y: 620, z: -1750 }, normal: { x: 0, y: 0, z: 1 }, radius: 74, hp: 9999, maxHp: 9999, friendly: true },
    ],
    hazards: [
      { id: 'hz_ion_1', kind: 'ion_cloud', position: { x: 520, y: 520, z: -720 }, radius: 190, height: 220, damagePerSec: 4 },
    ],
    waves: [
      {
        id: 'rl_w1',
        trigger: 'start',
        triggerValue: 0,
        announcement: 'Veyra Control: Approach relay gates northbound. Two scout drones detected downrange.',
        enemies: [
          { archetype: 'scout', count: 2, spreadRadius: 210, altitudeOffset: 25, distanceAhead: 680, callsignPrefix: 'VSP' },
        ],
      },
      {
        id: 'rl_w2',
        trigger: 'kills',
        triggerValue: 1,
        delaySec: 1.5,
        announcement: 'Hostile interceptor pair inbound from the east cloud shelf. Acquire lock.',
        enemies: [
          { archetype: 'scout', count: 1, spreadRadius: 180, altitudeOffset: 40, distanceAhead: 740, callsignPrefix: 'VSP' },
          { archetype: 'interceptor', count: 2, spreadRadius: 280, altitudeOffset: 50, distanceAhead: 820, callsignPrefix: 'KST' },
        ],
      },
      {
        id: 'rl_w3',
        trigger: 'objective',
        triggerValue: 1,
        triggerObjectiveId: 'gates',
        delaySec: 2.0,
        announcement: 'Calibration complete! Pursuit element entering corridor — watch the Lance flanker.',
        enemies: [
          { archetype: 'interceptor', count: 2, spreadRadius: 320, altitudeOffset: 60, distanceAhead: 860, callsignPrefix: 'KST' },
          { archetype: 'lance', count: 1, spreadRadius: 120, altitudeOffset: 110, distanceAhead: 980, callsignPrefix: 'HLB' },
        ],
      },
    ],
    medalThresholds: {
      silverScore: 1600,
      goldScore: 2600,
      parTimeSec: 210,
    },
    unlockReward: 'vector_nozzles',
  },
  {
    id: 'cloudbreak',
    code: 'OP-02',
    title: 'Cloudbreak',
    sector: 'Solis Transit Platform',
    durationLabel: '10–14 min',
    briefing:
      'A violent lightning squall surrounds the Solis transit platform. Expect wind shear, reduced cloud visibility, and telegraphed lightning discharges while defending the deck from three coordinated waves.',
    threatLevel: 'Moderate',
    environmentMood: 'cobalt_squall',
    seed: 229943,
    startingAltitude: 640,
    startingSpeed: 148,
    objectives: [
      {
        id: 'defend_plat',
        title: 'Defend Solis Platform',
        description: 'Keep the suspended transit deck intact.',
        kind: 'defend_structure',
        targetValue: 1,
      },
      {
        id: 'clear_swarm',
        title: 'Break Assault Swarm',
        description: 'Destroy 9 attacking drones and energy craft.',
        kind: 'destroy_count',
        targetValue: 9,
      },
      {
        id: 'bonus_shield',
        title: 'Bonus: High Precision',
        description: 'Destroy 11 hostiles before clearing the squall.',
        kind: 'destroy_count',
        targetValue: 11,
        optional: true,
      },
    ],
    structures: [
      { id: 'solis_plat', name: 'Solis Transit Platform', kind: 'platform', position: { x: 0, y: 420, z: -650 }, radius: 135, hp: 650, maxHp: 650, friendly: true },
    ],
    hazards: [
      { id: 'cb_storm_1', kind: 'lightning_cell', position: { x: -420, y: 600, z: -600 }, radius: 220, height: 420, damagePerSec: 11 },
      { id: 'cb_storm_2', kind: 'lightning_cell', position: { x: 460, y: 640, z: -850 }, radius: 210, height: 420, damagePerSec: 11 },
    ],
    waves: [
      {
        id: 'cb_w1',
        trigger: 'start',
        triggerValue: 0,
        announcement: 'Solis Control: Storm wall breached! Scout and interceptor flight closing on deck.',
        enemies: [
          { archetype: 'scout', count: 2, spreadRadius: 340, altitudeOffset: 40, distanceAhead: 740, callsignPrefix: 'VSP' },
          { archetype: 'interceptor', count: 2, spreadRadius: 280, altitudeOffset: 80, distanceAhead: 820, callsignPrefix: 'KST' },
        ],
      },
      {
        id: 'cb_w2',
        trigger: 'kills',
        triggerValue: 3,
        delaySec: 2.0,
        announcement: 'Warning: Lance drones establishing sniper arcs around the lightning cells.',
        enemies: [
          { archetype: 'lance', count: 2, spreadRadius: 420, altitudeOffset: 120, distanceAhead: 950, callsignPrefix: 'HLB' },
          { archetype: 'shielded', count: 1, spreadRadius: 150, altitudeOffset: 60, distanceAhead: 900, callsignPrefix: 'AEG' },
        ],
      },
      {
        id: 'cb_w3',
        trigger: 'kills',
        triggerValue: 6,
        delaySec: 2.5,
        announcement: 'Final surge inbound with a Bastion Guardian leading the formation.',
        enemies: [
          { archetype: 'interceptor', count: 2, spreadRadius: 350, altitudeOffset: 40, distanceAhead: 880, callsignPrefix: 'KST' },
          { archetype: 'shielded', count: 1, spreadRadius: 220, altitudeOffset: 90, distanceAhead: 940, callsignPrefix: 'AEG' },
          { archetype: 'guardian', count: 1, spreadRadius: 80, altitudeOffset: 140, distanceAhead: 1080, callsignPrefix: 'BST', isObjectiveTarget: true },
        ],
      },
    ],
    medalThresholds: {
      silverScore: 2800,
      goldScore: 4200,
      parTimeSec: 260,
    },
    unlockReward: 'ion_overclock',
  },
  {
    id: 'ion_divide',
    code: 'OP-03',
    title: 'Ion Divide',
    sector: 'Storm Harvester Spires',
    durationLabel: '11–15 min',
    briefing:
      'Command wingman Viper-2 inside a charged capacitor basin where ion storms degrade radar lock and ion charge speed. Neutralize Phantom flankers and shatter the Storm Harvester Spire.',
    threatLevel: 'High',
    environmentMood: 'ion_dusk',
    seed: 512039,
    startingAltitude: 710,
    startingSpeed: 154,
    objectives: [
      {
        id: 'destroy_harvester',
        title: 'Destroy Storm Harvester',
        description: 'Strike the hostile harvester pylon until it collapses.',
        kind: 'destroy_structure',
        targetValue: 1,
      },
      {
        id: 'clear_escorts',
        title: 'Eliminate Escort Flight',
        description: 'Down 8 hostile fighters defending the spire.',
        kind: 'destroy_count',
        targetValue: 8,
      },
      {
        id: 'bonus_phantoms',
        title: 'Bonus: Counter Mirage Squadron',
        description: 'Eliminate 10 hostile craft.',
        kind: 'destroy_count',
        targetValue: 10,
        optional: true,
      },
    ],
    structures: [
      { id: 'harvester_core', name: 'Storm Harvester Spire', kind: 'harvester', position: { x: 0, y: 560, z: -960 }, radius: 64, hp: 520, maxHp: 520, friendly: false },
    ],
    hazards: [
      { id: 'id_ion_1', kind: 'ion_cloud', position: { x: -280, y: 650, z: -920 }, radius: 220, height: 340, damagePerSec: 8 },
      { id: 'id_ion_2', kind: 'ion_cloud', position: { x: 310, y: 650, z: -980 }, radius: 220, height: 340, damagePerSec: 8 },
    ],
    waves: [
      {
        id: 'id_w1',
        trigger: 'start',
        triggerValue: 0,
        announcement: 'Viper-2 on your wing — issue tactical orders anytime. Phantom contacts ahead.',
        enemies: [
          { archetype: 'interceptor', count: 1, spreadRadius: 160, altitudeOffset: 20, distanceAhead: -120, callsignPrefix: 'VPR', isFriendly: true },
          { archetype: 'shielded', count: 2, spreadRadius: 340, altitudeOffset: 60, distanceAhead: 840, callsignPrefix: 'AEG' },
          { archetype: 'phantom', count: 2, spreadRadius: 420, altitudeOffset: 90, distanceAhead: 920, callsignPrefix: 'MRG' },
        ],
      },
      {
        id: 'id_w2',
        trigger: 'kills',
        triggerValue: 3,
        delaySec: 1.8,
        announcement: 'Harvester venting overload! Lance and Phantom reinforcements entering sector.',
        enemies: [
          { archetype: 'lance', count: 2, spreadRadius: 460, altitudeOffset: 130, distanceAhead: 940, callsignPrefix: 'HLB' },
          { archetype: 'phantom', count: 1, spreadRadius: 320, altitudeOffset: 60, distanceAhead: 880, callsignPrefix: 'MRG' },
          { archetype: 'shielded', count: 1, spreadRadius: 240, altitudeOffset: 80, distanceAhead: 910, callsignPrefix: 'AEG' },
        ],
      },
      {
        id: 'id_w3',
        trigger: 'objective',
        triggerValue: 1,
        triggerObjectiveId: 'destroy_harvester',
        delaySec: 1.5,
        announcement: 'Spire collapsed! Bastion Guardian counter-attacking — finish the escorts.',
        enemies: [
          { archetype: 'guardian', count: 1, spreadRadius: 60, altitudeOffset: 120, distanceAhead: 1020, callsignPrefix: 'BST', isObjectiveTarget: true },
          { archetype: 'interceptor', count: 2, spreadRadius: 360, altitudeOffset: 40, distanceAhead: 880, callsignPrefix: 'KST' },
        ],
      },
    ],
    medalThresholds: {
      silverScore: 3400,
      goldScore: 4900,
      parTimeSec: 290,
    },
    unlockReward: 'dual_seeker',
  },
  {
    id: 'black_zenith',
    code: 'OP-04',
    title: 'Black Zenith',
    sector: 'Orbital Lift Defense Zone',
    durationLabel: '12–16 min',
    briefing:
      'High-altitude assault in thin air around the Veyra orbital lift tether. Strip Archon-IX’s port and starboard ion generators to cripple its shield regeneration and cannon cadence, then break its formation.',
    threatLevel: 'Severe',
    environmentMood: 'black_zenith',
    seed: 993173,
    startingAltitude: 780,
    startingSpeed: 160,
    objectives: [
      {
        id: 'archon_boss',
        title: 'Defeat Archon-IX Dreadwing',
        description: 'Break its ion generators & dorsal relay, then finish the core hull.',
        kind: 'defeat_boss',
        targetValue: 1,
      },
      {
        id: 'escort_sweep',
        title: 'Clear Screening Escorts',
        description: 'Neutralize 4 screening energy craft.',
        kind: 'destroy_count',
        targetValue: 4,
      },
    ],
    structures: [
      { id: 'lift_pylon', name: 'Orbital Lift Tether', kind: 'lift_tower', position: { x: 0, y: 900, z: -1650 }, radius: 110, hp: 9999, maxHp: 9999, friendly: true },
    ],
    hazards: [
      { id: 'bz_storm_1', kind: 'lightning_cell', position: { x: -560, y: 780, z: -1150 }, radius: 260, height: 550, damagePerSec: 13 },
      { id: 'bz_storm_2', kind: 'ion_cloud', position: { x: 560, y: 820, z: -1100 }, radius: 260, height: 550, damagePerSec: 11 },
    ],
    waves: [
      {
        id: 'bz_w1',
        trigger: 'start',
        triggerValue: 0,
        announcement: 'All hands: Archon-IX anchored at the lift! Target its wing ion generators first.',
        enemies: [
          { archetype: 'boss_archon', count: 1, spreadRadius: 40, altitudeOffset: 80, distanceAhead: 980, callsignPrefix: 'ARCHON', isObjectiveTarget: true },
          { archetype: 'shielded', count: 2, spreadRadius: 420, altitudeOffset: 40, distanceAhead: 820, callsignPrefix: 'AEG' },
        ],
      },
      {
        id: 'bz_w2',
        trigger: 'time',
        triggerValue: 42,
        announcement: 'Archon-IX deploying Phantom screen! Use flares on incoming missile locks.',
        enemies: [
          { archetype: 'phantom', count: 2, spreadRadius: 480, altitudeOffset: 110, distanceAhead: 920, callsignPrefix: 'MRG' },
        ],
      },
      {
        id: 'bz_w3',
        trigger: 'kills',
        triggerValue: 3,
        delaySec: 2.0,
        announcement: 'Orbital lift capacitors surging! Lance drones entering the perimeter.',
        enemies: [
          { archetype: 'lance', count: 2, spreadRadius: 520, altitudeOffset: 130, distanceAhead: 980, callsignPrefix: 'HLB' },
        ],
      },
    ],
    medalThresholds: {
      silverScore: 4600,
      goldScore: 6800,
      parTimeSec: 320,
    },
    unlockReward: 'vx9_apex_livery',
  },
];

export function getMissionById(id: MissionId): MissionDef {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { assignAttackTokens, createEnemyEntity, ENEMY_SPECS, stepEnemyAI } from './ai';
import { SoundEngine } from './audio';
import {
  applyDirectionalDamage,
  checkOrientedGateCrossing,
  getComponentWorldPosition,
  segmentPointDistanceSq,
  testSweptComponentHit,
} from './collision';
import { buildMissionEnvironment, MOOD_PALETTES, type BuiltEnvironment } from './environment';
import {
  clamp,
  createInitialAircraftState,
  DEFAULT_FLIGHT_PARAMS,
  getAircraftForward,
  getAircraftRight,
  getAircraftUp,
  inverseRotateVecByQuat,
  NEUTRAL_WEATHER,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  quatSlerp,
  stepFlightPhysics,
  vecDot,
  vecNormalize,
} from './flight';
import { FlightInputHub } from './input';
import {
  computeMissionScoreBonus,
  createDirectorState,
  evaluateMissionWaves,
  evaluateObjectiveGraph,
  sampleWeather,
  type DirectorState,
} from './missionDirector';
import { getMissionById, MISSIONS } from './missions';
import {
  buildEnemyMesh,
  buildStructureMesh,
  buildVX9Wraith,
  buildWraithCockpit,
  type CockpitRig,
  type EnemyMeshRig,
  type PlayerJetRig,
} from './models';
import { computeEffectiveStats, computeMedal } from './profile';
import { ReplayRecorder, type ReplayFrame } from './replay';
import { createSeededRng } from './rng';
import {
  createProceduralTextures,
  updateLiveMfds,
  type ProceduralTexturePack,
} from './textures';
import type {
  AircraftState,
  CameraMode,
  DebriefSummary,
  Difficulty,
  EnemyArchetype,
  EnemyEntity,
  FlareEntity,
  GameModeState,
  HazardZone,
  HudProjection,
  HudSnapshot,
  MissileEntity,
  MissionDef,
  MissionId,
  MissionRuntimeObjective,
  PilotProfile,
  ProjectileEntity,
  QualityPreset,
  RadarContact,
  ReplayCameraMode,
  ReplayUiState,
  StructureEntity,
  Vec3,
  VitalState,
  WeaponState,
  WeatherSample,
  WingmanCommand,
} from './types';
import {
  buildRwrThreats,
  computeLeadPoint,
  createInitialWeaponState,
  stepMissileGuidance,
  updateMissileLock,
  updateWeaponCooldowns,
  WEAPON_SPECS,
} from './weapons';

const FIXED_DT = 1 / 60;
const MAX_PROJECTILES = 140;
const MAX_MISSILES = 24;
const MAX_FLARES = 20;
const MAX_PARTICLES = 260;

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onReplayState?: (state: ReplayUiState) => void;
  onGameOver: (summary: DebriefSummary, creditsEarned: number) => void;
  onWebglStatus: (lost: boolean, unavailable: boolean) => void;
  onPauseRequest: () => void;
  onCameraCycle: (mode: CameraMode) => void;
  onMuteToggle: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

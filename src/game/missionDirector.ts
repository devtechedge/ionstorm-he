import { clamp } from './flight';
import type {
  HazardZone,
  MissionDef,
  MissionId,
  MissionRuntimeObjective,
  StructureEntity,
  Vec3,
  WaveDef,
  WeatherSample,
} from './types';

export interface DirectorState {
  firedWaves: Set<string>;
  delayedWaves: Map<string, number>; // waveId -> remaining delay sec
}

export function createDirectorState(): DirectorState {
  return {
    firedWaves: new Set(),
    delayedWaves: new Map(),
  };
}

/**
 * Evaluates wave triggers (`start`, `time`, `kills`, `objective`) and honors `delaySec`.
 * Returns the waves ready to spawn on this simulation step.
 */
export function evaluateMissionWaves(
  mission: MissionDef,
  director: DirectorState,
  elapsedSec: number,
  kills: number,
  objectives: readonly MissionRuntimeObjective[],
  dt: number
): WaveDef[] {
  const ready: WaveDef[] = [];

  for (let i = 0; i < mission.waves.length; i++) {
    const wave = mission.waves[i];
    if (director.firedWaves.has(wave.id)) continue;

    // If wave is already counting down its delay timer
    if (director.delayedWaves.has(wave.id)) {
      const remaining = (director.delayedWaves.get(wave.id) ?? 0) - dt;
      if (remaining <= 0) {
        director.delayedWaves.delete(wave.id);
        director.firedWaves.add(wave.id);
        ready.push(wave);
      } else {
        director.delayedWaves.set(wave.id, remaining);
      }
      continue;
    }

    let triggered = false;
    if (wave.trigger === 'start') {
      triggered = true;
    } else if (wave.trigger === 'time') {
      triggered = elapsedSec >= wave.triggerValue;
    } else if (wave.trigger === 'kills') {
      triggered = kills >= wave.triggerValue;
    } else if (wave.trigger === 'objective') {
      if (wave.triggerObjectiveId) {
        const obj = objectives.find((o) => o.id === wave.triggerObjectiveId);
        triggered = Boolean(obj && obj.completed);
      } else {
        const completedCount = objectives.filter((o) => !o.optional && o.completed).length;
        triggered = completedCount >= wave.triggerValue;
      }
    }

    if (!triggered) continue;

    const delay = wave.delaySec ?? 0;
    if (delay > 0) {
      director.delayedWaves.set(wave.id, delay);
    } else {
      director.firedWaves.add(wave.id);
      ready.push(wave);
    }
  }

  return ready;
}

/**
 * Offsets a wave member inside a 2-D formation disc around the spawn anchor: lateral
 * (right axis), depth (along heading) and a vertical layer derived from the same angle.
 * Spreading on both horizontal axes stops wing pairs and lances from stacking on a line.
 */
export function computeFormationOffset(
  angleRad: number,
  spread: number
): { lateral: number; depth: number; vertical: number } {
  return {
    lateral: Math.cos(angleRad) * spread,
    depth: Math.sin(angleRad) * spread * 0.7,
    vertical: Math.sin(angleRad * 2) * spread * 0.25,
  };
}

export const KILL_CHAIN_WINDOW_SEC = 6.0;
export const KILL_CHAIN_STEP = 0.5;
export const KILL_CHAIN_MAX_MULT = 3.0;

/**
 * Arcade kill chain: each additional kill inside the chain window adds +50% score,
 * capped at x3. `chainIndex` is the 1-based position of the kill in the current chain.
 */
export function computeKillChain(
  baseScore: number,
  chainIndex: number
): { multiplier: number; bonus: number; total: number } {
  const multiplier = Math.min(KILL_CHAIN_MAX_MULT, 1 + Math.max(0, chainIndex - 1) * KILL_CHAIN_STEP);
  const total = Math.round(baseScore * multiplier);
  return { multiplier, bonus: total - baseScore, total };
}

/**
 * Updates objective completion, failure, and dependency unlocking deterministically.
 */
export function evaluateObjectiveGraph(
  objectives: MissionRuntimeObjective[],
  passedRingsCount: number,
  kills: number,
  structures: readonly StructureEntity[],
  bossSpawned: boolean,
  bossAlive: boolean,
  extracted: boolean
): { allPrimaryComplete: boolean; anyPrimaryFailed: boolean; failReason: string | null } {
  const byId = new Map<string, MissionRuntimeObjective>();
  objectives.forEach((o) => byId.set(o.id, o));

  let allPrimaryComplete = true;
  let anyPrimaryFailed = false;
  let failReason: string | null = null;

  for (const obj of objectives) {
    obj.unlocked = !obj.dependsOn || obj.dependsOn.every((depId) => byId.get(depId)?.completed);

    if (obj.kind === 'pass_gates') {
      obj.progress = passedRingsCount;
      obj.completed = obj.progress >= obj.targetValue;
    } else if (obj.kind === 'destroy_count') {
      obj.progress = kills;
      obj.completed = obj.progress >= obj.targetValue;
    } else if (obj.kind === 'defend_structure') {
      const plat = structures.find((s) => s.kind === 'platform');
      obj.progress = plat && !plat.destroyed ? 1 : 0;
      obj.failed = Boolean(plat?.destroyed);
      const killGoal = objectives.find((x) => !x.optional && x.kind === 'destroy_count')?.targetValue ?? 9;
      obj.completed = Boolean(plat && !plat.destroyed && kills >= killGoal);
      if (obj.failed && !failReason) {
        failReason = `${plat?.name ?? 'Protected structure'} was destroyed.`;
      }
    } else if (obj.kind === 'destroy_structure') {
      const harv = structures.find((s) => s.kind === 'harvester');
      obj.progress = harv?.destroyed ? 1 : 0;
      obj.completed = Boolean(harv?.destroyed);
    } else if (obj.kind === 'defeat_boss') {
      obj.progress = bossSpawned && !bossAlive ? 1 : 0;
      obj.completed = obj.progress >= 1;
    } else if (obj.kind === 'extract') {
      obj.progress = extracted ? 1 : 0;
      obj.completed = extracted;
    }

    if (!obj.optional) {
      if (!obj.completed) allPrimaryComplete = false;
      if (obj.failed) anyPrimaryFailed = true;
    }
  }

  return { allPrimaryComplete, anyPrimaryFailed, failReason };
}

/**
 * Computes mission end score bonuses rewarding accuracy, missiles, evasion,
 * low damage, optional objectives, and beating par time.
 */
export function computeMissionScoreBonus(params: {
  shotsFired: number;
  shotsHit: number;
  missileKills: number;
  evasionScore: number;
  damageTaken: number;
  clearTimeSec: number;
  parTimeSec: number;
  optionalCompleted: number;
  victory: boolean;
}): number {
  if (!params.victory) return 0;
  const accuracy = params.shotsFired > 0 ? params.shotsHit / params.shotsFired : 0;
  const accBonus = Math.round(accuracy * 320);
  const missileBonus = params.missileKills * 90;
  const evasionBonus = Math.round(clamp(params.evasionScore, 0, 500));
  const cleanBonus = Math.max(0, Math.round((120 - params.damageTaken) * 3));
  const timeBonus = Math.max(0, Math.round((params.parTimeSec - params.clearTimeSec) * 2.5));
  const optBonus = params.optionalCompleted * 350;
  return accBonus + missileBonus + evasionBonus + cleanBonus + timeBonus + optBonus;
}

/**
 * Deterministic environmental weather sampling affecting flight physics, visibility,
 * turbulence, wind shear, lightning telegraphs, and sensor/ion interference.
 */
export function sampleWeather(
  missionId: MissionId,
  pos: Vec3,
  hazards: readonly HazardZone[],
  simTime: number
): WeatherSample {
  let windX = 0;
  const windY = 0;
  let windZ = 0;
  let turbMag = 0;
  let visMult = 1.0;
  let ion = 0;
  let inCloud = false;
  let lightningWarning = false;
  let densityMult = 1.0;

  if (missionId === 'redline') {
    windX = Math.sin(simTime * 0.14) * 3.2;
    turbMag = 0.08;
  } else if (missionId === 'cloudbreak') {
    // Active cobalt storm squall: strong wind shear & low-deck cloud opacity
    windX = Math.sin(simTime * 0.25 + pos.y * 0.008) * 14.5;
    windZ = Math.cos(simTime * 0.19) * 8.0;
    turbMag = pos.y < 520 ? 0.52 : 0.28;
    if (pos.y < 280) {
      inCloud = true;
      visMult = 0.58;
    } else if (pos.y < 420) {
      visMult = 0.78;
    }
  } else if (missionId === 'ion_divide') {
    // Charged atmospheric divide with gentle base interference near harvester
    windX = Math.cos(simTime * 0.22) * 7.5;
    turbMag = 0.2;
    ion = 0.12;
  } else if (missionId === 'black_zenith') {
    // High-altitude orbital lift zone: thinner air & upper-atmosphere jet stream
    densityMult = 0.88;
    windX = Math.sin(simTime * 0.18) * 11.0;
    turbMag = 0.16;
  }

  for (let i = 0; i < hazards.length; i++) {
    const hz = hazards[i];
    const d = Math.hypot(pos.x - hz.position.x, pos.z - hz.position.z);
    const dy = Math.abs(pos.y - hz.position.y);
    if (d < hz.radius * 1.15 && dy < hz.height * 0.65) {
      const strength = clamp(1 - d / (hz.radius * 1.15), 0.15, 1);
      if (hz.kind === 'ion_cloud') {
        ion = Math.max(ion, clamp(0.35 + strength * 0.65, 0, 1));
        turbMag = Math.max(turbMag, 0.35 * strength);
        visMult = Math.min(visMult, 0.68);
      } else if (hz.kind === 'lightning_cell') {
        turbMag = Math.max(turbMag, 0.75 * strength);
        visMult = Math.min(visMult, 0.52);
        inCloud = true;
        if (hz.telegraphTimer > 0 || hz.activeFlash > 0) {
          lightningWarning = true;
        }
      }
    }
  }

  const turbX = Math.sin(simTime * 5.7 + pos.z * 0.015) * turbMag * 16;
  const turbY = Math.cos(simTime * 4.3 + pos.x * 0.018) * turbMag * 14;
  const turbZ = Math.sin(simTime * 6.1 + pos.y * 0.012) * turbMag * 10;

  return {
    airDensityMult: densityMult,
    wind: { x: windX, y: windY, z: windZ },
    turbulence: { x: turbX, y: turbY, z: turbZ },
    turbulenceIntensity: turbMag,
    visibilityMult: visMult,
    ionInterference: ion,
    inCloud,
    lightningWarning,
  };
}

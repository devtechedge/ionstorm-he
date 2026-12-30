import type { ControlSettings, MissionId, MissionRecord, PilotProfile, UpgradeDef, UpgradeSlotId } from './types';

export const PROFILE_STORAGE_KEY = 'ionstorm_skyfront_profile_v2';
export const LEGACY_V1_KEY = 'ionstorm_skyfront_profile_v1';

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'vector_nozzles',
    slot: 'engines',
    name: 'Vector Thrust Nozzles',
    summary: '+12% top speed and faster acceleration.',
    tradeoff: 'Trade-off: -6% roll authority at low speed.',
    cost: 450,
    modifiers: { maxSpeedPct: 0.12, turnRatePct: -0.06 },
  },
  {
    id: 'agility_vanes',
    slot: 'engines',
    name: 'Canard Agility Vanes',
    summary: '+14% pitch & roll turn rate.',
    tradeoff: 'Trade-off: -6% maximum airspeed.',
    cost: 550,
    modifiers: { turnRatePct: 0.14, maxSpeedPct: -0.06 },
  },
  {
    id: 'titanium_skin',
    slot: 'airframe',
    name: 'Layered Titanium Plating',
    summary: '+25% hull integrity.',
    tradeoff: 'Trade-off: -5% turn rate from added mass.',
    cost: 500,
    modifiers: { hullPct: 0.25, turnRatePct: -0.05 },
  },
  {
    id: 'aegis_capacitor',
    slot: 'airframe',
    name: 'Aegis Shield Capacitor',
    summary: '+35% shield capacity & faster recovery.',
    tradeoff: 'Trade-off: -10% hull armor.',
    cost: 650,
    modifiers: { shieldPct: 0.35, hullPct: -0.1 },
  },
  {
    id: 'dual_seeker',
    slot: 'ordnance',
    name: 'Dual-Seeker Missile Rack',
    summary: '+4 missile capacity (12 total).',
    tradeoff: 'Trade-off: -12% missile lock speed.',
    cost: 600,
    modifiers: { maxMissilesDelta: 4, lockSpeedPct: -0.12 },
  },
  {
    id: 'ion_overclock',
    slot: 'ordnance',
    name: 'Overclocked Ion Coil',
    summary: '+35% ion cannon damage vs shields.',
    tradeoff: 'Trade-off: -15% nose cannon heat capacity.',
    cost: 700,
    modifiers: { ionDamagePct: 0.35, cannonHeatCapPct: -0.15 },
  },
  {
    id: 'rapid_lock',
    slot: 'avionics',
    name: 'Predictive Seeker Array',
    summary: '+28% missile lock-on speed.',
    tradeoff: 'Trade-off: -2 decoy flares.',
    cost: 550,
    modifiers: { lockSpeedPct: 0.28, flareCountDelta: -2 },
  },
  {
    id: 'chaff_dispenser',
    slot: 'avionics',
    name: 'Expanded Flare Bay',
    summary: '+4 defensive decoy flares.',
    tradeoff: 'Trade-off: -8% shield capacity.',
    cost: 400,
    modifiers: { flareCountDelta: 4, shieldPct: -0.08 },
  },
];

export const DEFAULT_SETTINGS: ControlSettings = {
  sensitivity: 1.0,
  deadZone: 0.08,
  buttonScale: 1.0,
  controlOpacity: 0.9,
  handedness: 'right',
  invertPitch: false,
  mouseSteer: true,
  coordinatedTurn: true,
  autoLevel: true,
  aimAssist: true,
  stallProtect: true,
  rudderTrim: 0,
  gyroEnabled: false,
  gyroSensitivity: 1.0,
  hapticsEnabled: true,
  showTouchControls: 'auto',
  audioVolume: 0.72,
  muted: false,
  musicEnabled: true,
  quality: 'balanced',
  dynamicResolution: true,
  showFps: true,
  reducedMotion: false,
  difficulty: 'pilot',
  cameraMode: 'cockpit',
};

function defaultMissionRecord(): MissionRecord {
  return {
    completed: false,
    bestScore: 0,
    bestTimeSec: null,
    medal: 'none',
    attempts: 0,
  };
}

export function createDefaultProfile(): PilotProfile {
  return {
    schemaVersion: 2,
    callsign: 'WRAITH-1',
    credits: 300,
    totalKills: 0,
    totalSorties: 0,
    unlockedAircraft: ['vx9_wraith'],
    equippedAircraft: 'vx9_wraith',
    unlockedUpgrades: [],
    equippedUpgrades: {
      engines: null,
      airframe: null,
      ordnance: null,
      avionics: null,
    },
    missionRecords: {
      redline: defaultMissionRecord(),
      cloudbreak: defaultMissionRecord(),
      ion_divide: defaultMissionRecord(),
      black_zenith: defaultMissionRecord(),
      gauntlet: defaultMissionRecord(),
    },
    completedTutorial: false,
    settings: { ...DEFAULT_SETTINGS },
  };
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return val < min ? min : val > max ? max : val;
}

/**
 * Validates and migrates any stored pilot profile (including legacy v1 or corrupted shapes) to schema v2.
 */
export function migrateProfile(raw: unknown): PilotProfile {
  const base = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.callsign === 'string' && obj.callsign.trim().length > 0) {
    base.callsign = obj.callsign.trim().slice(0, 16).toUpperCase();
  }
  base.credits = Math.max(0, Math.round(clampNum(obj.credits, 0, 999999, base.credits)));
  base.totalKills = Math.max(0, Math.round(clampNum(obj.totalKills ?? obj.kills, 0, 999999, 0)));
  base.totalSorties = Math.max(0, Math.round(clampNum(obj.totalSorties, 0, 999999, 0)));
  base.completedTutorial = Boolean(obj.completedTutorial);

  if (Array.isArray(obj.unlockedUpgrades)) {
    const validIds = new Set(UPGRADES.map((u) => u.id));
    base.unlockedUpgrades = obj.unlockedUpgrades.filter((id): id is string => typeof id === 'string' && validIds.has(id));
  }

  if (Array.isArray(obj.unlockedAircraft)) {
    base.unlockedAircraft = Array.from(
      new Set(['vx9_wraith', ...obj.unlockedAircraft.filter((x): x is string => typeof x === 'string')])
    );
  }

  if (obj.equippedUpgrades && typeof obj.equippedUpgrades === 'object') {
    const eq = obj.equippedUpgrades as Record<string, unknown>;
    (['engines', 'airframe', 'ordnance', 'avionics'] as UpgradeSlotId[]).forEach((slot) => {
      const candidate = eq[slot];
      if (typeof candidate === 'string' && base.unlockedUpgrades.includes(candidate)) {
        base.equippedUpgrades[slot] = candidate;
      }
    });
  }

  // Migrate missionRecords (v1 used flat `scores` map optionally)
  const rawRecords = (obj.missionRecords ?? obj.missions) as Record<string, unknown> | undefined;
  const ids: MissionId[] = ['redline', 'cloudbreak', 'ion_divide', 'black_zenith', 'gauntlet'];
  if (rawRecords && typeof rawRecords === 'object') {
    for (const id of ids) {
      const r = rawRecords[id] as Record<string, unknown> | undefined;
      if (r && typeof r === 'object') {
        const medal = r.medal === 'bronze' || r.medal === 'silver' || r.medal === 'gold' ? r.medal : 'none';
        base.missionRecords[id] = {
          completed: Boolean(r.completed),
          bestScore: Math.max(0, Math.round(clampNum(r.bestScore, 0, 999999, 0))),
          bestTimeSec: typeof r.bestTimeSec === 'number' && Number.isFinite(r.bestTimeSec) ? r.bestTimeSec : null,
          medal,
          attempts: Math.max(0, Math.round(clampNum(r.attempts, 0, 9999, 0))),
        };
      }
    }
  }

  if (obj.settings && typeof obj.settings === 'object') {
    const s = obj.settings as Record<string, unknown>;
    base.settings = {
      sensitivity: clampNum(s.sensitivity, 0.5, 1.8, DEFAULT_SETTINGS.sensitivity),
      deadZone: clampNum(s.deadZone, 0.02, 0.25, DEFAULT_SETTINGS.deadZone),
      buttonScale: clampNum(s.buttonScale, 0.8, 1.35, DEFAULT_SETTINGS.buttonScale),
      controlOpacity: clampNum(s.controlOpacity, 0.45, 1.0, DEFAULT_SETTINGS.controlOpacity),
      handedness: s.handedness === 'left' ? 'left' : 'right',
      invertPitch: Boolean(s.invertPitch),
      mouseSteer: typeof s.mouseSteer === 'boolean' ? s.mouseSteer : DEFAULT_SETTINGS.mouseSteer,
      coordinatedTurn: typeof s.coordinatedTurn === 'boolean' ? s.coordinatedTurn : DEFAULT_SETTINGS.coordinatedTurn,
      autoLevel: typeof s.autoLevel === 'boolean' ? s.autoLevel : DEFAULT_SETTINGS.autoLevel,
      aimAssist: typeof s.aimAssist === 'boolean' ? s.aimAssist : DEFAULT_SETTINGS.aimAssist,
      stallProtect: typeof s.stallProtect === 'boolean' ? s.stallProtect : DEFAULT_SETTINGS.stallProtect,
      rudderTrim: clampNum(s.rudderTrim, -0.35, 0.35, 0),
      gyroEnabled: Boolean(s.gyroEnabled),
      gyroSensitivity: clampNum(s.gyroSensitivity, 0.5, 1.8, 1.0),
      hapticsEnabled: typeof s.hapticsEnabled === 'boolean' ? s.hapticsEnabled : true,
      showTouchControls:
        s.showTouchControls === 'always' || s.showTouchControls === 'off' ? s.showTouchControls : 'auto',
      audioVolume: clampNum(s.audioVolume, 0, 1, DEFAULT_SETTINGS.audioVolume),
      muted: Boolean(s.muted),
      musicEnabled: typeof s.musicEnabled === 'boolean' ? s.musicEnabled : true,
      quality: s.quality === 'high' || s.quality === 'performance' ? s.quality : 'balanced',
      dynamicResolution: typeof s.dynamicResolution === 'boolean' ? s.dynamicResolution : true,
      showFps: typeof s.showFps === 'boolean' ? s.showFps : true,
      reducedMotion: Boolean(s.reducedMotion),
      difficulty: s.difficulty === 'ace' || s.difficulty === 'apex' ? s.difficulty : 'pilot',
      cameraMode:
        s.cameraMode === 'chase' ||
        s.cameraMode === 'wing' ||
        s.cameraMode === 'tactical' ||
        s.cameraMode === 'orbit'
          ? s.cameraMode
          : s.cameraMode === 'replay'
            ? 'orbit'
            : 'cockpit',
    };
  }

  return base;
}

export function loadProfile(): PilotProfile {
  if (typeof window === 'undefined') return createDefaultProfile();
  try {
    const rawV2 = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (rawV2) {
      return migrateProfile(JSON.parse(rawV2));
    }
    const rawV1 = window.localStorage.getItem(LEGACY_V1_KEY);
    if (rawV1) {
      const migrated = migrateProfile(JSON.parse(rawV1));
      saveProfile(migrated);
      return migrated;
    }
  } catch {
    return createDefaultProfile();
  }
  return createDefaultProfile();
}

export function saveProfile(profile: PilotProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export interface EffectivePilotStats {
  maxSpeedMult: number;
  turnRateMult: number;
  hullMult: number;
  shieldMult: number;
  maxMissiles: number;
  lockSpeedMult: number;
  ionDamageMult: number;
  cannonHeatCapMult: number;
  maxFlares: number;
}

export function computeEffectiveStats(profile: PilotProfile): EffectivePilotStats {
  const stats: EffectivePilotStats = {
    maxSpeedMult: 1,
    turnRateMult: 1,
    hullMult: 1,
    shieldMult: 1,
    maxMissiles: 8,
    lockSpeedMult: 1,
    ionDamageMult: 1,
    cannonHeatCapMult: 1,
    maxFlares: 6,
  };

  Object.values(profile.equippedUpgrades).forEach((upgradeId) => {
    if (!upgradeId) return;
    const def = UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return;
    const m = def.modifiers;
    if (m.maxSpeedPct) stats.maxSpeedMult += m.maxSpeedPct;
    if (m.turnRatePct) stats.turnRateMult += m.turnRatePct;
    if (m.hullPct) stats.hullMult += m.hullPct;
    if (m.shieldPct) stats.shieldMult += m.shieldPct;
    if (m.maxMissilesDelta) stats.maxMissiles += m.maxMissilesDelta;
    if (m.lockSpeedPct) stats.lockSpeedMult += m.lockSpeedPct;
    if (m.ionDamagePct) stats.ionDamageMult += m.ionDamagePct;
    if (m.cannonHeatCapPct) stats.cannonHeatCapMult += m.cannonHeatCapPct;
    if (m.flareCountDelta) stats.maxFlares += m.flareCountDelta;
  });

  stats.maxSpeedMult = Math.max(0.75, stats.maxSpeedMult);
  stats.turnRateMult = Math.max(0.75, stats.turnRateMult);
  stats.hullMult = Math.max(0.75, stats.hullMult);
  stats.shieldMult = Math.max(0.7, stats.shieldMult);
  stats.maxMissiles = Math.max(4, stats.maxMissiles);
  stats.lockSpeedMult = Math.max(0.65, stats.lockSpeedMult);
  stats.ionDamageMult = Math.max(0.75, stats.ionDamageMult);
  stats.cannonHeatCapMult = Math.max(0.65, stats.cannonHeatCapMult);
  stats.maxFlares = Math.max(3, stats.maxFlares);
  return stats;
}

export function computeMedal(
  victory: boolean,
  score: number,
  thresholds: { silverScore: number; goldScore: number }
): 'none' | 'bronze' | 'silver' | 'gold' {
  if (!victory) return 'none';
  if (score >= thresholds.goldScore) return 'gold';
  if (score >= thresholds.silverScore) return 'silver';
  return 'bronze';
}

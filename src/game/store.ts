import { create } from 'zustand';
import {
  createDefaultProfile,
  loadProfile,
  saveProfile,
  UPGRADES,
} from './profile';
import type {
  CameraMode,
  ControlSettings,
  DebriefSummary,
  GameModeState,
  HudSnapshot,
  MissionId,
  PilotProfile,
  ReplayUiState,
  UpgradeSlotId,
} from './types';

export type MenuTab = 'operations' | 'hangar' | 'records' | 'settings';

interface GameStore {
  gameState: GameModeState;
  menuTab: MenuTab;
  menuOpen: boolean;
  selectedMissionId: MissionId;
  profile: PilotProfile;
  hud: HudSnapshot | null;
  debrief: DebriefSummary | null;
  replay: ReplayUiState;
  webglLost: boolean;
  webglUnavailable: boolean;

  hydrateProfile: () => void;
  setGameState: (state: GameModeState) => void;
  setMenuTab: (tab: MenuTab) => void;
  setMenuOpen: (open: boolean) => void;
  selectMission: (id: MissionId) => void;
  updateSettings: (patch: Partial<ControlSettings>) => void;
  setCameraMode: (mode: CameraMode) => void;
  buyOrEquipUpgrade: (upgradeId: string) => void;
  unequipSlot: (slot: UpgradeSlotId) => void;
  setCallsign: (callsign: string) => void;
  recordDebrief: (summary: DebriefSummary, creditsEarned: number) => void;
  setHud: (snapshot: HudSnapshot) => void;
  setReplayState: (state: ReplayUiState) => void;
  clearDebrief: () => void;
  setWebglStatus: (lost: boolean, unavailable: boolean) => void;
  resetProgress: () => void;
}

const DEFAULT_REPLAY_STATE: ReplayUiState = {
  active: false,
  playing: false,
  timeSec: 0,
  durationSec: 0,
  speed: 1,
  camera: 'chase',
  events: [],
};

export const useGameStore = create<GameStore>((set, get) => ({
  gameState: 'title',
  menuTab: 'operations',
  menuOpen: false,
  selectedMissionId: 'redline',
  profile: createDefaultProfile(),
  hud: null,
  debrief: null,
  replay: DEFAULT_REPLAY_STATE,
  webglLost: false,
  webglUnavailable: false,

  hydrateProfile: () => {
    const loaded = loadProfile();
    set({ profile: loaded });
  },

  setGameState: (state) => {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = state;
    }
    set({ gameState: state });
  },

  setMenuTab: (tab) => set({ menuTab: tab, menuOpen: true }),
  setMenuOpen: (open) => set({ menuOpen: open }),
  selectMission: (id) => set({ selectedMissionId: id }),

  updateSettings: (patch) => {
    const cur = get().profile;
    const next: PilotProfile = {
      ...cur,
      settings: { ...cur.settings, ...patch },
    };
    saveProfile(next);
    set({ profile: next });
  },

  setCameraMode: (mode) => {
    get().updateSettings({ cameraMode: mode });
  },

  buyOrEquipUpgrade: (upgradeId) => {
    const def = UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return;
    const cur = get().profile;
    const owned = cur.unlockedUpgrades.includes(upgradeId);
    if (!owned) {
      if (cur.credits < def.cost) return;
      const next: PilotProfile = {
        ...cur,
        credits: cur.credits - def.cost,
        unlockedUpgrades: [...cur.unlockedUpgrades, upgradeId],
        equippedUpgrades: { ...cur.equippedUpgrades, [def.slot]: upgradeId },
      };
      saveProfile(next);
      set({ profile: next });
    } else {
      const next: PilotProfile = {
        ...cur,
        equippedUpgrades: { ...cur.equippedUpgrades, [def.slot]: upgradeId },
      };
      saveProfile(next);
      set({ profile: next });
    }
  },

  unequipSlot: (slot) => {
    const cur = get().profile;
    const next: PilotProfile = {
      ...cur,
      equippedUpgrades: { ...cur.equippedUpgrades, [slot]: null },
    };
    saveProfile(next);
    set({ profile: next });
  },

  setCallsign: (callsign) => {
    const clean = callsign.trim().slice(0, 16).toUpperCase() || 'WRAITH-1';
    const next: PilotProfile = { ...get().profile, callsign: clean };
    saveProfile(next);
    set({ profile: next });
  },

  recordDebrief: (summary, creditsEarned) => {
    const cur = get().profile;
    const prevRec = cur.missionRecords[summary.missionId];
    const medalRank = { none: 0, bronze: 1, silver: 2, gold: 3 };
    const nextMedal =
      medalRank[summary.medal] >= medalRank[prevRec.medal] ? summary.medal : prevRec.medal;
    const bestScore = Math.max(prevRec.bestScore, summary.score);
    const bestTime =
      summary.victory && (prevRec.bestTimeSec === null || summary.clearTimeSec < prevRec.bestTimeSec)
        ? summary.clearTimeSec
        : prevRec.bestTimeSec;

    const unlockedUpgrades = [...cur.unlockedUpgrades];
    if (
      summary.newUnlock &&
      UPGRADES.some((u) => u.id === summary.newUnlock) &&
      !unlockedUpgrades.includes(summary.newUnlock)
    ) {
      unlockedUpgrades.push(summary.newUnlock);
    }

    const next: PilotProfile = {
      ...cur,
      credits: cur.credits + Math.max(0, Math.round(creditsEarned)),
      totalKills: cur.totalKills + summary.kills,
      totalSorties: cur.totalSorties + 1,
      unlockedUpgrades,
      completedTutorial: cur.completedTutorial || (summary.missionId === 'redline' && summary.victory),
      missionRecords: {
        ...cur.missionRecords,
        [summary.missionId]: {
          completed: prevRec.completed || summary.victory,
          bestScore,
          bestTimeSec: bestTime,
          medal: nextMedal,
          attempts: prevRec.attempts + 1,
        },
      },
    };
    saveProfile(next);
    set({
      profile: next,
      debrief: { ...summary, bestScore },
    });
  },

  setHud: (snapshot) => set({ hud: snapshot }),
  setReplayState: (state) => set({ replay: state }),
  clearDebrief: () => set({ debrief: null }),
  setWebglStatus: (lost, unavailable) => set({ webglLost: lost, webglUnavailable: unavailable }),

  resetProgress: () => {
    const fresh = createDefaultProfile();
    saveProfile(fresh);
    set({ profile: fresh, debrief: null });
  },
}));

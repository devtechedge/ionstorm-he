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

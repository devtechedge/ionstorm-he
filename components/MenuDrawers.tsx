'use client';

import { Award, Check, ChevronRight, Play, RotateCcw, Shield, Sliders, X } from 'lucide-react';
import { MISSIONS } from '@/src/game/missions';
import { UPGRADES } from '@/src/game/profile';
import type { MenuTab } from '@/src/game/store';
import type {
  CameraMode,
  ControlSettings,
  Difficulty,
  MissionId,
  PilotProfile,
  QualityPreset,
  UpgradeSlotId,
} from '@/src/game/types';

interface MenuDrawersProps {
  open: boolean;
  activeTab: MenuTab;
  profile: PilotProfile;
  selectedMissionId: MissionId;
  onClose: () => void;
  onTabChange: (tab: MenuTab) => void;
  onSelectMission: (id: MissionId) => void;
  onLaunchMission: (id: MissionId) => void;
  onUpdateSettings: (patch: Partial<ControlSettings>) => void;
  onBuyOrEquipUpgrade: (id: string) => void;
  onUnequipSlot: (slot: UpgradeSlotId) => void;
  onSetCallsign: (callsign: string) => void;
  onCalibrateGyro: () => void;
  onRequestGyro?: () => Promise<boolean>;
  onResetProgress: () => void;
}

const SLOT_LABELS: Record<UpgradeSlotId, string> = {
  engines: 'Engines',
  airframe: 'Airframe',
  ordnance: 'Ordnance',
  avionics: 'Avionics',
};

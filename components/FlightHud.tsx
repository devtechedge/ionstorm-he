'use client';

import { Camera, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { CameraMode, HudSnapshot, WingmanCommand } from '@/src/game/types';

interface FlightHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onPause: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onCycleTarget: () => void;
  onRestart: () => void;
  onWingmanCommand?: (cmd: WingmanCommand) => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  cockpit: 'COCKPIT',
  chase: 'CHASE',
  wing: 'WING',
  tactical: 'TAC',
  orbit: 'ORBIT',
};

const WINGMAN_CMDS: Array<{ id: WingmanCommand; label: string }> = [
  { id: 'attack_target', label: 'ATK' },
  { id: 'cover_me', label: 'CVR' },
  { id: 'engage_nearest', label: 'FREE' },
  { id: 'regroup', label: 'FORM' },
  { id: 'defend_objective', label: 'DEF' },
];

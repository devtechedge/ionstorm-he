'use client';

import { useEffect, useRef, useState } from 'react';
import { Crosshair, Flame, Shield, Sparkles, Target, Zap } from 'lucide-react';
import type { ControlSettings, HudSnapshot } from '@/src/game/types';

interface TouchControlsProps {
  settings: ControlSettings;
  hud: HudSnapshot | null;
  onStickChange: (x: number, y: number) => void;
  onThrottleChange: (val: number, afterburner: boolean) => void;
  onBrakeChange: (active: boolean) => void;
  onCannonChange: (firing: boolean) => void;
  onAction: (action: 'missile' | 'ion' | 'flare' | 'shield' | 'cycle') => void;
}

function capturePointer(element: Element, pointerId: number): void {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Synthetic or already released pointer: capture is best effort.
  }
}

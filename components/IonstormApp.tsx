'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Smartphone } from 'lucide-react';
import { FlightHud } from './FlightHud';
import { MenuDrawers } from './MenuDrawers';
import { PWAInstallButton } from './PWAInstallButton';
import { ReplayBar } from './ReplayBar';
import { DebriefModal, PauseModal } from './StatusModals';
import { TouchControls } from './TouchControls';
import { IonstormEngine } from '@/src/game/engine';
import { getMissionById } from '@/src/game/missions';
import { useGameStore } from '@/src/game/store';
import type { CameraMode, MissionId } from '@/src/game/types';

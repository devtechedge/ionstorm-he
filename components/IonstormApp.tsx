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
import { getMissionById, MISSIONS } from '@/src/game/missions';
import { useGameStore } from '@/src/game/store';
import type { CameraMode, MissionId } from '@/src/game/types';

export function IonstormApp() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<IonstormEngine | null>(null);
  const replayReturnModeRef = useRef<'paused' | 'gameover'>('gameover');

  const gameState = useGameStore((s) => s.gameState);
  const menuTab = useGameStore((s) => s.menuTab);
  const menuOpen = useGameStore((s) => s.menuOpen);
  const selectedMissionId = useGameStore((s) => s.selectedMissionId);
  const profile = useGameStore((s) => s.profile);
  const hud = useGameStore((s) => s.hud);
  const debrief = useGameStore((s) => s.debrief);
  const replay = useGameStore((s) => s.replay);
  const webglLost = useGameStore((s) => s.webglLost);
  const webglUnavailable = useGameStore((s) => s.webglUnavailable);
  const [isPortraitCombat, setIsPortraitCombat] = useState(false);
  const portraitRef = useRef(false);
  const portraitAutoPausedRef = useRef(false);

  const hydrateProfile = useGameStore((s) => s.hydrateProfile);
  const setGameState = useGameStore((s) => s.setGameState);
  const setMenuTab = useGameStore((s) => s.setMenuTab);
  const setMenuOpen = useGameStore((s) => s.setMenuOpen);
  const selectMission = useGameStore((s) => s.selectMission);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const setCameraMode = useGameStore((s) => s.setCameraMode);
  const buyOrEquipUpgrade = useGameStore((s) => s.buyOrEquipUpgrade);
  const unequipSlot = useGameStore((s) => s.unequipSlot);
  const setCallsign = useGameStore((s) => s.setCallsign);
  const recordDebrief = useGameStore((s) => s.recordDebrief);
  const setHud = useGameStore((s) => s.setHud);
  const setReplayState = useGameStore((s) => s.setReplayState);
  const clearDebrief = useGameStore((s) => s.clearDebrief);
  const setWebglStatus = useGameStore((s) => s.setWebglStatus);
  const resetProgress = useGameStore((s) => s.resetProgress);

  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 680;
      portraitRef.current = portrait;
      setIsPortraitCombat(portrait);
    };
    const timer = window.setTimeout(check, 0);
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  const launchMission = useCallback(
    (missionId: MissionId) => {
      selectMission(missionId);
      setMenuOpen(false);
      clearDebrief();
      setGameState('playing');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      // Attempt landscape lock on mobile browsers that allow it (graceful no-op otherwise)
      try {
        const orientation = window.screen?.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        if (window.matchMedia('(pointer: coarse)').matches && orientation?.lock) {
          void orientation.lock('landscape').catch(() => undefined);
        }
      } catch {
        // Gracefully continue if browser refuses lock
      }
      engineRef.current?.startMission(missionId);
    },
    [clearDebrief, selectMission, setGameState, setMenuOpen]
  );

  // Portrait screens have no touch controls, so freeze the simulation instead of letting
  // the fight continue without input. Leaving portrait resumes the auto-paused sortie.
  useEffect(() => {
    if (isPortraitCombat && gameState === 'playing') {
      portraitAutoPausedRef.current = true;
      setGameState('paused');
      engineRef.current?.setMode('paused');
    } else if (!isPortraitCombat && gameState === 'paused' && portraitAutoPausedRef.current) {
      portraitAutoPausedRef.current = false;
      setGameState('playing');
      engineRef.current?.setMode('playing');
    }
  }, [gameState, isPortraitCombat, setGameState]);

  const handlePauseToggle = useCallback(() => {
    const cur = useGameStore.getState().gameState;
    if (cur === 'playing') {
      setGameState('paused');
      engineRef.current?.setMode('paused');
    } else if (cur === 'paused') {
      setMenuOpen(false);
      setGameState('playing');
      engineRef.current?.setMode('playing');
    }
  }, [setGameState, setMenuOpen]);

  const handleReturnToTitle = useCallback(() => {
    setMenuOpen(false);
    clearDebrief();
    setGameState('title');
    engineRef.current?.setMode('title');
    engineRef.current?.previewMission(useGameStore.getState().selectedMissionId);
  }, [clearDebrief, setGameState, setMenuOpen]);

  const handleCycleCamera = useCallback(() => {
    const order: CameraMode[] = ['cockpit', 'chase', 'wing', 'tactical', 'orbit'];
    const cur = useGameStore.getState().profile.settings.cameraMode;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    setCameraMode(next);
  }, [setCameraMode]);

  const handleToggleMute = useCallback(() => {
    const cur = useGameStore.getState().profile.settings.muted;
    updateSettings({ muted: !cur });
  }, [updateSettings]);

  // Mount Three.js engine once
  useEffect(() => {
    hydrateProfile();
    const initialProfile = useGameStore.getState().profile;

    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    const container = mountRef.current;
    if (!container) return;

    const engine = new IonstormEngine(container, initialProfile, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onReplayState: (rs) => setReplayState(rs),
      onGameOver: (summary, creditsEarned) => {
        recordDebrief(summary, creditsEarned);
        setGameState('gameover');
      },
      onWebglStatus: (lost, unavailable) => setWebglStatus(lost, unavailable),
      onPauseRequest: () => handlePauseToggle(),
      onCameraCycle: (mode) => setCameraMode(mode),
      onMuteToggle: () => handleToggleMute(),
    });
    engineRef.current = engine;

    // Support ?autostart=1 to jump directly into cockpit flight
    const params = new URLSearchParams(window.location.search);
    // Optional local playtest handle (?debug=1) so scripted QA can read flight state and steer inputs
    if (params.get('debug') === '1') {
      Object.assign(window, { __ionstorm: engine });
    }
    let autoStartTimer: number | null = null;
    if (params.get('autostart') === '1') {
      const mParam = params.get('mission');
      const knownIds = MISSIONS.map((m) => m.id) as string[];
      const startId: MissionId = mParam && knownIds.includes(mParam) ? (mParam as MissionId) : 'redline';
      autoStartTimer = window.setTimeout(() => launchMission(startId), 60);
    }

    return () => {
      if (autoStartTimer !== null) window.clearTimeout(autoStartTimer);
      engine.dispose();
      engineRef.current = null;
    };
  }, [
    handlePauseToggle,
    handleToggleMute,
    hydrateProfile,
    launchMission,
    recordDebrief,
    setCameraMode,
    setGameState,
    setHud,
    setReplayState,
    setWebglStatus,
  ]);

  // Keep engine synced with profile/settings changes without tearing down WebGL
  useEffect(() => {
    engineRef.current?.syncProfile(profile);
  }, [profile]);

  // Virtual-stick mouse steering: pointer offset from the screen centre steers the jet while
  // flying (cursor at the reticle = neutral); zeroed whenever flight is not active.
  useEffect(() => {
    if (gameState !== 'playing') {
      engineRef.current?.input.setMouseAxes(0, 0);
      return;
    }
    const onMove = (e: MouseEvent) => {
      const reach = Math.min(window.innerWidth, window.innerHeight) * 0.38;
      const nx = (e.clientX - window.innerWidth / 2) / reach;
      const ny = (window.innerHeight / 2 - e.clientY) / reach;
      engineRef.current?.input.setMouseAxes(nx, ny);
    };
    const release = () => engineRef.current?.input.setMouseAxes(0, 0);
    window.addEventListener('mousemove', onMove);
    document.addEventListener('mouseleave', release);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', release);
      window.removeEventListener('blur', release);
      engineRef.current?.input.setMouseAxes(0, 0);
    };
  }, [gameState]);

  // Release held mouse buttons on mouseup anywhere in the window or when focus leaves,
  // so releasing over the HUD or outside the canvas cannot leave the cannon firing.
  useEffect(() => {
    const release = () => engineRef.current?.input.setMouseButtons(false, false);
    window.addEventListener('mouseup', release);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('mouseup', release);
      window.removeEventListener('blur', release);
    };
  }, []);

  // Title screen keyboard start shortcut (Enter / Space)
  useEffect(() => {
    if (gameState !== 'title' || menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        launchMission(selectedMissionId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameState, launchMission, menuOpen, selectedMissionId]);

  const activeMission = getMissionById(selectedMissionId);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#081221]">
      {/* Isolated WebGL canvas mount node */}
      <div
        ref={mountRef}
        className={`fixed inset-0 z-0 ${gameState === 'playing' ? 'touch-game' : ''}`}
        onMouseDown={(e) => {
          if (gameState !== 'playing') return;
          engineRef.current?.unlockAudio();
          if (e.button === 0) engineRef.current?.input.setMouseButtons(true, false);
          if (e.button === 2) engineRef.current?.input.setMouseButtons(false, true);
        }}
        onMouseUp={() => engineRef.current?.input.setMouseButtons(false, false)}
        onContextMenu={(e) => {
          if (gameState === 'playing') e.preventDefault();
        }}
      />

      {/* WebGL unavailable or lost fallback */}
      {(webglUnavailable || webglLost) && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#081221]/95 p-6 text-center">
          <h1 className="font-display text-2xl font-bold text-white">
            {webglUnavailable ? '3D Graphics Unavailable' : 'WebGL Context Interrupted'}
          </h1>
          <p className="mt-2 max-w-md text-sm text-slate-300">
            {webglUnavailable
              ? 'IONSTORM: SKYFRONT requires WebGL support to render the Veyra Expanse cockpit.'
              : 'Your graphics driver reset the WebGL context. Reload to resume flight.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded bg-amber-500 px-5 text-sm font-bold text-slate-950"
          >
            <RotateCcw className="h-4 w-4" />
            Reload Flight Engine
          </button>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {gameState === 'title' && !menuOpen && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between safe-pad bg-gradient-to-r from-[#071222]/80 via-[#071222]/32 to-transparent">
          {/* Minimal Top Row */}
          <div className="pointer-events-auto flex items-center justify-between gap-4 px-2 pt-2 sm:px-6">
            <span className="font-mono-hud text-xs tracking-widest text-cyan-200 hud-text-shadow">
              {profile.callsign} · {profile.credits} CR
            </span>
            <div className="flex items-center gap-2">
              <PWAInstallButton />
            </div>
          </div>

          {/* Left-third negative-space title lockup */}
          <div className="pointer-events-auto max-w-lg px-2 sm:px-8">
            <svg
              viewBox="0 0 420 92"
              className="w-full max-w-[390px] drop-shadow-[0_6px_24px_rgba(0,0,0,0.65)]"
              role="img"
              aria-label="IONSTORM: SKYFRONT"
            >
              <g fill="none" stroke="#22d3ee" strokeWidth="2.5">
                <path d="M4 14 L24 14 L34 4" />
                <path d="M4 82 L146 82" opacity="0.55" />
              </g>
              <text
                x="4"
                y="50"
                fill="#f8fafc"
                fontFamily="var(--font-oxanium), sans-serif"
                fontSize="44"
                fontWeight="700"
                letterSpacing="4"
              >
                IONSTORM
              </text>
              <text
                x="6"
                y="74"
                fill="#f5a524"
                fontFamily="var(--font-oxanium), sans-serif"
                fontSize="18"
                fontWeight="600"
                letterSpacing="8.5"
              >
                SKYFRONT
              </text>
              <path d="M312 18 L398 34 L346 42 L386 64 L322 50 Z" fill="#22d3ee" opacity="0.88" />
            </svg>

            <p className="mt-2 font-body text-sm text-slate-200 hud-text-shadow sm:text-base">
              Own the storm. Break the formation.
            </p>
            <p className="mt-1 font-mono-hud text-xs text-cyan-200/90 hud-text-shadow">
              {activeMission.code} · {activeMission.title} · {activeMission.sector}
            </p>

            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => launchMission(selectedMissionId)}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded bg-amber-500 px-6 font-display text-sm font-bold tracking-wider text-slate-950 shadow-lg transition hover:bg-amber-400 active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-current" />
                Deploy
              </button>
              <button
                type="button"
                onClick={() => setMenuTab('operations')}
                className="inline-flex min-h-[48px] items-center justify-center rounded border border-slate-300/45 bg-[#091629]/80 px-5 font-display text-xs font-semibold tracking-wider text-white hover:bg-[#132948]"
              >
                Operations
              </button>
              <button
                type="button"
                onClick={() => setMenuTab('hangar')}
                className="inline-flex min-h-[48px] items-center justify-center rounded border border-cyan-300/35 bg-[#091629]/75 px-4 font-display text-xs font-semibold tracking-wider text-cyan-200 hover:bg-[#132948]"
              >
                Hangar
              </button>
              <button
                type="button"
                onClick={() => setMenuTab('settings')}
                className="inline-flex min-h-[48px] items-center justify-center rounded border border-slate-500/45 bg-[#091629]/70 px-4 font-display text-xs font-semibold tracking-wider text-slate-200 hover:bg-[#132948]"
              >
                Settings
              </button>
            </div>
          </div>

          {/* Flat borderless inline control hint */}
          <div className="px-2 pb-1 text-center font-mono-hud text-[10px] leading-relaxed text-slate-200/85 hud-text-shadow sm:px-8 sm:text-left sm:text-[11px]">
            <span className="hidden sm:inline">
              Mouse steers · WASD / Arrows Fly · Space Cannon · E Missile · Q Ion · F Flares · T Target · V Camera · Esc Pause
            </span>
            <span className="sm:hidden">
              Touch flight controls active in landscape · Rotate for combat
            </span>
          </div>
        </div>
      )}

      {/* ACTIVE FLIGHT HUD */}
      {gameState === 'playing' && hud && (
        <>
          <FlightHud
            hud={hud}
            muted={profile.settings.muted}
            showFps={profile.settings.showFps}
            onPause={handlePauseToggle}
            onCycleCamera={handleCycleCamera}
            onToggleMute={handleToggleMute}
            onCycleTarget={() => engineRef.current?.input.triggerOneShot('cycle')}
            onRestart={() => launchMission(selectedMissionId)}
            onWingmanCommand={(cmd) => engineRef.current?.setWingmanCommand(cmd)}
          />
          {!isPortraitCombat && (
            <TouchControls
              settings={profile.settings}
              hud={hud}
              onStickChange={(x, y) => {
                if (engineRef.current) {
                  engineRef.current.input.touch.stickX = x;
                  engineRef.current.input.touch.stickY = y;
                }
              }}
              onThrottleChange={(val, ab) => {
                if (engineRef.current) {
                  engineRef.current.input.touch.throttle = val;
                  engineRef.current.input.touch.afterburner = ab;
                }
              }}
              onBrakeChange={(active) => engineRef.current?.input.setBrake(active)}
              onCannonChange={(firing) => {
                if (engineRef.current) {
                  engineRef.current.input.touch.fireCannon = firing;
                }
              }}
              onAction={(action) => engineRef.current?.input.triggerOneShot(action)}
            />
          )}
          {isPortraitCombat && (
            <div className="fixed inset-x-4 bottom-8 z-30 flex items-center justify-center gap-2.5 rounded border border-cyan-400/60 bg-[#071324]/92 px-4 py-3 text-center text-xs font-medium text-cyan-100 shadow-lg">
              <Smartphone className="h-5 w-5 shrink-0 rotate-90 text-amber-300" />
              <span>Rotate to landscape for full cockpit dogfighting controls</span>
            </div>
          )}
        </>
      )}

      {/* REPLAY PLAYBACK BAR */}
      {gameState === 'replay' && (
        <ReplayBar
          replay={replay}
          onTogglePlay={() => engineRef.current?.toggleReplayPlay()}
          onScrub={(ratio) => engineRef.current?.scrubReplay(ratio)}
          onJumpTime={(timeSec) => engineRef.current?.jumpReplayTime(timeSec)}
          onSetSpeed={(speed) => engineRef.current?.setReplaySpeed(speed)}
          onSetCamera={(cam) => engineRef.current?.setReplayCamera(cam)}
          onExit={() => {
            const ret = replayReturnModeRef.current;
            engineRef.current?.stopReplay(ret);
            setGameState(ret);
          }}
        />
      )}

      {/* PORTRAIT AUTO-PAUSE OVERLAY */}
      {gameState === 'paused' && !menuOpen && isPortraitCombat && (
        <div
          role="dialog"
          aria-label="Rotate to landscape to resume"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#050c18]/85 p-4"
        >
          <div className="w-full max-w-xs rounded border border-cyan-400/60 bg-[#0d1b2d] p-6 text-center text-slate-100 shadow-2xl">
            <Smartphone className="mx-auto h-9 w-9 rotate-90 text-amber-300" />
            <div className="mt-3 font-mono-hud text-xs text-cyan-300">SORTIE PAUSED</div>
            <h2 className="mt-1 font-display text-xl font-bold text-white">Rotate to landscape to resume</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              {activeMission.code} - {activeMission.title} is frozen while the screen is upright, so the
              dogfight picks up exactly where you left it.
            </p>
            <button
              type="button"
              onClick={handleReturnToTitle}
              className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded border border-slate-700 text-sm font-semibold text-slate-300 hover:bg-slate-800"
            >
              Return to Title
            </button>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {gameState === 'paused' && !menuOpen && !isPortraitCombat && (
        <PauseModal
          missionTitle={`${activeMission.code} - ${activeMission.title}`}
          onResume={handlePauseToggle}
          onRestart={() => launchMission(selectedMissionId)}
          onOpenSettings={() => setMenuTab('settings')}
          onWatchReplay={
            hud?.replayAvailable
              ? () => {
                  replayReturnModeRef.current = 'paused';
                  if (engineRef.current?.startReplay()) {
                    setGameState('replay');
                  }
                }
              : undefined
          }
          onQuitToTitle={handleReturnToTitle}
        />
      )}

      {/* DEBRIEF / GAME OVER MODAL */}
      {gameState === 'gameover' && debrief && (
        <DebriefModal
          debrief={debrief}
          onRetry={() => launchMission(debrief.missionId)}
          onNextMission={(id) => launchMission(id)}
          onWatchReplay={() => {
            replayReturnModeRef.current = 'gameover';
            if (engineRef.current?.startReplay()) {
              setGameState('replay');
            }
          }}
          onReturnTitle={handleReturnToTitle}
        />
      )}

      {/* OPERATIONS / HANGAR / RECORDS / SETTINGS DRAWER */}
      <MenuDrawers
        open={menuOpen}
        activeTab={menuTab}
        profile={profile}
        selectedMissionId={selectedMissionId}
        onClose={() => setMenuOpen(false)}
        onTabChange={(tab) => setMenuTab(tab)}
        onSelectMission={(id) => {
          selectMission(id);
          engineRef.current?.previewMission(id);
        }}
        onLaunchMission={launchMission}
        onUpdateSettings={updateSettings}
        onBuyOrEquipUpgrade={buyOrEquipUpgrade}
        onUnequipSlot={unequipSlot}
        onSetCallsign={setCallsign}
        onCalibrateGyro={() => engineRef.current?.input.calibrateGyro()}
        onRequestGyro={async () => {
          if (!engineRef.current) return false;
          return engineRef.current.input.requestGyroPermission();
        }}
        onResetProgress={resetProgress}
      />
    </main>
  );
}

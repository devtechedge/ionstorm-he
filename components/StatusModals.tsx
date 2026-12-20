'use client';

import { Award, ChevronRight, Film, Home, Play, RotateCcw, Sliders } from 'lucide-react';
import { MISSIONS } from '@/src/game/missions';
import type { DebriefSummary, MissionId } from '@/src/game/types';

interface PauseModalProps {
  missionTitle: string;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onWatchReplay?: () => void;
  onQuitToTitle: () => void;
}

export function PauseModal({
  missionTitle,
  onResume,
  onRestart,
  onOpenSettings,
  onWatchReplay,
  onQuitToTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#050c18]/80 p-4">
      <div className="w-full max-w-sm rounded border border-slate-600/60 bg-[#0d1b2d] p-6 text-slate-100 shadow-2xl">
        <div className="font-mono-hud text-xs text-cyan-300">SORTIE PAUSED</div>
        <h2 className="mt-1 font-display text-2xl font-bold text-white">{missionTitle}</h2>
        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded bg-amber-500 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            <Play className="h-4 w-4" />
            Resume Flight
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded border border-slate-600 bg-[#10223b] text-sm font-semibold text-white hover:bg-[#173052]"
          >
            <RotateCcw className="h-4 w-4" />
            Restart Operation
          </button>
          {onWatchReplay && (
            <button
              type="button"
              onClick={onWatchReplay}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded border border-fuchsia-400/60 bg-fuchsia-500/15 text-sm font-semibold text-fuchsia-100 hover:bg-fuchsia-500/25"
            >
              <Film className="h-4 w-4" />
              Watch Replay
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded border border-slate-600 bg-[#10223b] text-sm font-semibold text-slate-200 hover:bg-[#173052]"
          >
            <Sliders className="h-4 w-4" />
            Controls & Settings
          </button>
          <button
            type="button"
            onClick={onQuitToTitle}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded border border-slate-700 text-sm font-semibold text-slate-300 hover:bg-slate-800"
          >
            <Home className="h-4 w-4" />
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
}

interface DebriefModalProps {
  debrief: DebriefSummary;
  onRetry: () => void;
  onNextMission: (id: MissionId) => void;
  onWatchReplay?: () => void;
  onReturnTitle: () => void;
}

export function DebriefModal({
  debrief,
  onRetry,
  onNextMission,
  onWatchReplay,
  onReturnTitle,
}: DebriefModalProps) {
  const curIdx = MISSIONS.findIndex((m) => m.id === debrief.missionId);
  const nextMission = curIdx >= 0 && curIdx < MISSIONS.length - 1 ? MISSIONS[curIdx + 1] : null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#050c18]/86 p-4">
      <div className="w-full max-w-lg rounded border border-slate-600/70 bg-[#0b1729] p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-hud text-xs text-cyan-300">
            {debrief.missionCode} · {debrief.missionTitle}
          </span>
          <span
            className={`font-display text-xs font-bold tracking-wider ${
              debrief.victory ? 'text-cyan-300' : 'text-rose-400'
            }`}
          >
            {debrief.victory ? 'OPERATION COMPLETE' : 'SORTIE LOST'}
          </span>
        </div>

        <h2 className="mt-1 font-display text-3xl font-bold text-white">
          {debrief.victory ? 'Skies Secured' : 'Aircraft Down'}
        </h2>
        <p className="mt-1 text-sm text-slate-300">{debrief.reason}</p>

        <div className="mt-5 grid grid-cols-3 gap-3 border-y border-slate-700/80 py-4 font-mono-hud">
          <div>
            <div className="text-[11px] text-slate-400">Score</div>
            <div className="text-xl font-bold text-amber-300">{debrief.score}</div>
            <div className="text-[10px] text-slate-500">Best {debrief.bestScore}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Kills</div>
            <div className="text-xl font-bold text-cyan-200">{debrief.kills}</div>
            <div className="text-[10px] text-slate-500">Acc {debrief.accuracyPct}%</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Time</div>
            <div className="text-xl font-bold text-white">{debrief.clearTimeSec}s</div>
            <div className="text-[10px] text-slate-500">Dmg {debrief.damageTaken}</div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <span>
            Objectives {debrief.objectivesCompleted}/{debrief.objectivesTotal} · MSL KO {debrief.missileKills} · Evasion +{debrief.evasionScore}
          </span>
          {debrief.medal !== 'none' && (
            <span className="inline-flex items-center gap-1 font-semibold capitalize text-amber-300">
              <Award className="h-4 w-4" />
              {debrief.medal} Medal
            </span>
          )}
          {debrief.newUnlock && (
            <span className="text-cyan-300">Unlocked: {debrief.newUnlock.replaceAll('_', ' ')}</span>
          )}
        </div>

        <div className="mt-6 flex flex-wrap gap-2.5">
          {debrief.victory && nextMission && (
            <button
              type="button"
              data-start="true"
              onClick={() => onNextMission(nextMission.id)}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400"
            >
              Next: {nextMission.title}
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            data-start={!debrief.victory || !nextMission ? 'true' : undefined}
            onClick={onRetry}
            className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded border border-cyan-400/60 bg-cyan-500/15 px-4 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/25"
          >
            <RotateCcw className="h-4 w-4" />
            {debrief.victory ? 'Replay' : 'Retry Sortie'}
          </button>
          {debrief.replayReady && onWatchReplay && (
            <button
              type="button"
              onClick={onWatchReplay}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded border border-fuchsia-400/60 bg-fuchsia-500/15 px-4 text-sm font-semibold text-fuchsia-100 hover:bg-fuchsia-500/25"
            >
              <Film className="h-4 w-4" />
              Watch Replay
            </button>
          )}
          <button
            type="button"
            onClick={onReturnTitle}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded border border-slate-700 px-4 text-sm font-semibold text-slate-300 hover:bg-slate-800"
          >
            <Home className="h-4 w-4" />
            Menu
          </button>
        </div>
      </div>
    </div>
  );
}

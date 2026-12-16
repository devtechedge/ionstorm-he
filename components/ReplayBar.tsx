'use client';

import { Camera, Pause, Play, X } from 'lucide-react';
import type { ReplayCameraMode, ReplayUiState } from '@/src/game/types';

interface ReplayBarProps {
  replay: ReplayUiState;
  onTogglePlay: () => void;
  onScrub: (ratio: number) => void;
  onJumpTime: (timeSec: number) => void;
  onSetSpeed: (speed: number) => void;
  onSetCamera: (camera: ReplayCameraMode) => void;
  onExit: () => void;
}

const SPEEDS = [0.25, 0.5, 1, 2];
const CAMERAS: ReplayCameraMode[] = ['chase', 'cockpit', 'orbit'];

const EVENT_COLORS: Record<string, string> = {
  missile_launch: '#22d3ee',
  hit: '#f59e0b',
  kill: '#fb7185',
  damage: '#ef4444',
  boss_phase: '#e879f9',
  gate_clear: '#38bdf8',
};

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function ReplayBar({
  replay,
  onTogglePlay,
  onScrub,
  onJumpTime,
  onSetSpeed,
  onSetCamera,
  onExit,
}: ReplayBarProps) {
  const progress = replay.durationSec > 0 ? Math.min(1, Math.max(0, replay.timeSec / replay.durationSec)) : 0;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center safe-pad"
      data-testid="replay-bar"
    >
      <div className="pointer-events-auto w-full max-w-3xl rounded border border-cyan-400/50 bg-[#071222]/92 px-3 py-2.5 text-slate-100 shadow-2xl sm:px-4">
        {/* Header strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-rose-400" aria-hidden="true" />
            <span className="font-display text-xs font-bold tracking-wider text-cyan-200">
              COMBAT REPLAY
            </span>
            <span className="font-mono-hud text-[11px] text-slate-300">
              {formatTime(replay.timeSec)} / {formatTime(replay.durationSec)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onSetSpeed(sp)}
                className={`min-h-[30px] rounded px-2 font-mono-hud text-[10px] font-semibold ${
                  Math.abs(replay.speed - sp) < 0.01
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-slate-600/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {sp}x
              </button>
            ))}
            <button
              type="button"
              onClick={onExit}
              aria-label="Exit replay"
              className="ml-1 inline-flex min-h-[30px] items-center gap-1 rounded border border-slate-500/70 px-2.5 font-mono-hud text-[10px] font-semibold text-slate-200 hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Exit
            </button>
          </div>
        </div>

        {/* Timeline scrubber with discrete event markers */}
        <div className="relative flex h-6 items-center">
          <input
            type="range"
            min="0"
            max="1"
            step="0.002"
            value={progress}
            aria-label="Replay timeline scrubber"
            onChange={(e) => onScrub(Number(e.target.value))}
            className="w-full cursor-pointer accent-cyan-400"
          />
          {replay.durationSec > 0 &&
            replay.events.map((ev, idx) => {
              const leftPct = Math.min(100, Math.max(0, (ev.timeSec / replay.durationSec) * 100));
              return (
                <button
                  key={`${ev.kind}_${ev.timeSec}_${idx}`}
                  type="button"
                  title={`${ev.label} (${formatTime(ev.timeSec)})`}
                  aria-label={`Jump to ${ev.label}`}
                  onClick={() => onJumpTime(ev.timeSec)}
                  style={{
                    left: `${leftPct}%`,
                    backgroundColor: EVENT_COLORS[ev.kind] ?? '#22d3ee',
                  }}
                  className="absolute top-0 h-2 w-2 -translate-x-1/2 rounded-full ring-1 ring-black/70 hover:scale-125"
                />
              );
            })}
        </div>

        {/* Playback & Camera buttons */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded bg-cyan-500 px-3.5 font-display text-xs font-bold text-slate-950 hover:bg-cyan-400"
          >
            {replay.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {replay.playing ? 'Pause' : 'Play'}
          </button>

          <div className="flex items-center gap-1.5">
            <Camera className="h-3.5 w-3.5 text-cyan-300" />
            {CAMERAS.map((cam) => (
              <button
                key={cam}
                type="button"
                onClick={() => onSetCamera(cam)}
                className={`min-h-[32px] rounded border px-2.5 font-mono-hud text-[10px] uppercase ${
                  replay.camera === cam
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                    : 'border-slate-600/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {cam}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

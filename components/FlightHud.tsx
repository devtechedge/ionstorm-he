'use client';

import { Fragment } from 'react';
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
  showFps?: boolean;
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

export function FlightHud({
  hud,
  muted,
  onPause,
  onCycleCamera,
  onToggleMute,
  onCycleTarget,
  onRestart,
  onWingmanCommand,
  showFps = true,
}: FlightHudProps) {
  const fpsReady = hud.perf.fps > 0;
  const fpsTone = !fpsReady
    ? 'text-slate-300'
    : hud.perf.fps >= 50
      ? 'text-emerald-300'
      : hud.perf.fps >= 30
        ? 'text-amber-300'
        : 'text-rose-400';
  return (
    <div
      data-testid="flight-hud"
      data-replay-ready={hud.replayAvailable ? 'true' : 'false'}
      className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none"
    >
      {/* Peripheral damage flash */}
      {hud.damageFlash > 0.02 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 border-[10px] border-rose-500/70"
          style={{ opacity: hud.damageFlash * 0.75 }}
        />
      )}

      {/* Afterburner edge glow: a cheap, readable sense of speed */}
      {hud.afterburner && (
        <div
          aria-hidden="true"
          className="fixed inset-0"
          style={{ boxShadow: 'inset 0 0 130px 26px rgba(56, 189, 248, 0.18)' }}
        />
      )}

      {/* World-projected target diamonds, active relay ring, and ballistic lead pip */}
      {hud.projections.map((p) => {
        const isRing = p.archetype === 'relay_ring' || p.archetype === 'extraction_gate';
        const borderCol = p.friendly
          ? p.archetype === 'extraction_gate'
            ? 'border-amber-400'
            : 'border-cyan-300'
          : p.locked
            ? 'border-rose-400'
            : p.isSelected
              ? 'border-fuchsia-400'
              : 'border-fuchsia-400/60';

        // Off-screen or behind-camera contacts collapse to a frame-edge arrow so the
        // player always has a turn cue, not only the small radar.
        if (!p.inFront || p.offscreen) {
          const arrowFill = p.friendly
            ? p.archetype === 'extraction_gate'
              ? '#fbbf24'
              : '#67e8f9'
            : p.locked
              ? '#fb7185'
              : p.isSelected
                ? '#e879f9'
                : 'rgba(232, 121, 249, 0.72)';
          return (
            <div
              key={p.id}
              data-hud-edge={p.id}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              className="fixed -translate-x-1/2 -translate-y-1/2"
            >
              <div
                style={{ transform: `rotate(${p.edgeAngleDeg ?? 0}deg)` }}
                className="flex h-7 w-7 items-center justify-center"
                aria-hidden="true"
              >
                <svg width="16" height="16" viewBox="0 0 16 16">
                  <path d="M3 2 L14 8 L3 14 Z" fill={arrowFill} stroke="#0b1729" strokeWidth="1" />
                </svg>
              </div>
              {(p.isSelected || p.isObjective) && (
                <div className="mt-0.5 whitespace-nowrap text-center font-mono-hud text-[9px] font-semibold text-white hud-text-shadow">
                  {p.label} {p.distance}m
                </div>
              )}
            </div>
          );
        }

        const showLabel = p.isSelected || isRing || p.distance < 480;
        return (
          <div key={p.id}>
            <div
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              className="fixed -translate-x-1/2 -translate-y-1/2"
            >
              <div
                className={`border ${borderCol} ${
                  p.isSelected ? 'h-9 w-9 border-2' : isRing ? 'h-7 w-7 border-2' : 'h-4 w-4'
                } ${isRing ? 'rounded-full' : 'rotate-45'}`}
              />
              {showLabel && (
                <div className="mt-1.5 whitespace-nowrap text-center font-mono-hud text-[10px] font-semibold text-white hud-text-shadow">
                  {p.label} {p.distance}m
                </div>
              )}
              {!p.friendly && p.isSelected && (
                <div className="mx-auto mt-0.5 h-1 w-10 bg-black/60">
                  <div className="h-full bg-fuchsia-400" style={{ width: `${p.hpRatio * 100}%` }} />
                </div>
              )}
            </div>

            {p.leadVisible && p.leadX !== undefined && p.leadY !== undefined && (
              <div
                style={{ left: `${p.leadX * 100}%`, top: `${p.leadY * 100}%` }}
                className="fixed -translate-x-1/2 -translate-y-1/2"
                aria-hidden="true"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-amber-300/90">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Floating combat text: score popups, shield breaks, component kills */}
      {hud.popups.map((p) => {
        const k = Math.max(0, Math.min(1, p.ttl / p.maxTtl));
        return (
          <div
            key={p.id}
            data-testid="hud-popup"
            style={{
              left: `${p.x * 100}%`,
              top: `calc(${p.y * 100}% - ${(1 - k) * 36}px)`,
              opacity: Math.min(1, k * 1.5),
            }}
            className={`pointer-events-none fixed -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-display text-sm font-bold tracking-wider hud-text-shadow ${
              p.tone === 'shield' ? 'text-cyan-200' : p.tone === 'info' ? 'text-amber-200' : 'text-amber-300'
            }`}
          >
            {p.text}
          </div>
        );
      })}

      {/* Center boresight crosshair + lock ring + hit marker */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
        <svg width="88" height="88" viewBox="0 0 96 96" className="opacity-90">
          <circle
            cx="48"
            cy="48"
            r="34"
            fill="none"
            stroke={hud.lockStatus === 'locked' ? '#fb7185' : hud.lockStatus === 'acquiring' ? '#f5a524' : '#22d3ee'}
            strokeWidth="1.5"
            strokeDasharray="14 40"
            opacity="0.7"
          />
          {hud.lockProgress > 0.02 && (
            <circle
              cx="48"
              cy="48"
              r="30"
              fill="none"
              stroke={hud.lockStatus === 'locked' ? '#fb7185' : '#f5a524'}
              strokeWidth="2.5"
              strokeDasharray={`${Math.PI * 60 * hud.lockProgress} ${Math.PI * 60}`}
              transform="rotate(-90 48 48)"
            />
          )}
          <line x1="36" y1="48" x2="43" y2="48" stroke="#e2f7ff" strokeWidth="2" />
          <line x1="53" y1="48" x2="60" y2="48" stroke="#e2f7ff" strokeWidth="2" />
          <line x1="48" y1="36" x2="48" y2="43" stroke="#e2f7ff" strokeWidth="2" />
          <line x1="48" y1="53" x2="48" y2="60" stroke="#e2f7ff" strokeWidth="2" />
          <circle cx="48" cy="48" r="1.5" fill="#22d3ee" />
          {hud.hitMarkerTimer > 0 && (
            <g stroke="#fde047" strokeWidth="2.5">
              <line x1="38" y1="38" x2="43" y2="43" />
              <line x1="58" y1="38" x2="53" y2="43" />
              <line x1="38" y1="58" x2="43" y2="53" />
              <line x1="58" y1="58" x2="53" y2="53" />
            </g>
          )}
          {/* Directional RWR threat bearing arcs around boresight */}
          {hud.rwrThreats.map((t) => {
            const rad = ((t.angleDeg - 90) * Math.PI) / 180;
            const span = 0.24;
            const r = 43;
            const x1 = 48 + Math.cos(rad - span) * r;
            const y1 = 48 + Math.sin(rad - span) * r;
            const x2 = 48 + Math.cos(rad + span) * r;
            const y2 = 48 + Math.sin(rad + span) * r;
            return (
              <path
                key={t.id}
                d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`}
                fill="none"
                stroke={t.kind === 'missile' ? '#fb7185' : '#f5a524'}
                strokeWidth={t.kind === 'missile' ? '3.5' : '2.5'}
                opacity={0.55 + t.severity * 0.45}
              />
            );
          })}
        </svg>
      </div>

      {/* Top-Left: Mission Objectives, Score & Compact Mobile Radar + Vitals */}
      <div className="fixed left-0 top-0 max-w-[270px] safe-pad">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono-hud text-xs font-semibold text-cyan-200 hud-text-shadow">
          <span>{hud.missionTitle}</span>
          <span className="text-slate-400">·</span>
          <span className="text-amber-300" data-testid="hud-score">{hud.score}</span>
          {hud.totalWaves > 1 && (
            <span className="text-cyan-300/90" data-testid="hud-wave">
              WAVE {Math.max(1, Math.min(hud.waveIndex, hud.totalWaves))}/{hud.totalWaves}
            </span>
          )}
          {hud.killChain >= 2 && hud.killChainTimer > 0 && (
            <span
              data-testid="hud-chain"
              className="rounded border border-amber-400/70 bg-amber-500/15 px-1 font-bold text-amber-200"
            >
              CHAIN x{Math.min(3, 1 + (hud.killChain - 1) * 0.5)} · {hud.killChainTimer.toFixed(1)}s
            </span>
          )}
        </div>
        <div className="mt-0.5 space-y-0.5 text-[11px] leading-snug text-slate-100 hud-text-shadow">
          {hud.objectives
            .filter((o) => !o.optional || o.completed)
            .slice(0, 3)
            .map((obj) => (
              <div key={obj.id} className={obj.completed ? 'text-cyan-300 line-through opacity-80' : ''}>
                {obj.title}: {obj.progress}/{obj.targetValue}
              </div>
            ))}
        </div>
        {/* Compact mobile speed/alt/hull/shield readout keeps bottom free for virtual stick */}
        <div className="mt-1.5 flex items-center gap-2 font-mono-hud text-[10px] text-slate-100 lg:hidden hud-text-shadow">
          <span className="text-cyan-300">SHD {hud.shieldPct}%</span>
          <span className={hud.hullPct < 30 ? 'text-rose-400' : 'text-amber-300'}>HULL {hud.hullPct}%</span>
          <span>{hud.speedKts} KT</span>
          <span>{hud.altitudeM}m</span>
        </div>
        {/* Compact top-left radar on mobile landscape (never hits left thumb stick) */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Radar scope, tap to cycle target"
          onClick={(e) => {
            e.currentTarget.blur();
            onCycleTarget();
          }}
          className="pointer-events-auto relative mt-1.5 h-14 w-14 overflow-hidden rounded-full border border-cyan-300/50 bg-[#061220]/75 lg:hidden"
        >
          <div className="absolute inset-2 rounded-full border border-cyan-300/20" />
          <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-200" />
          {hud.radarContacts.map((c) => {
            const left = 50 + c.dx * 44;
            const top = 50 + c.dz * 44;
            return (
              <Fragment key={c.id}>
                <span
                  style={{ left: `${left}%`, top: `${top}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
                    c.missile
                      ? 'h-1.5 w-1.5 bg-amber-400'
                      : c.friendly
                        ? 'h-1.5 w-1.5 bg-cyan-300'
                        : c.selected
                          ? 'h-2 w-2 border border-white bg-fuchsia-400'
                          : 'h-1.5 w-1.5 bg-fuchsia-500'
                  }`}
                />
                {!c.missile && c.dy !== 0 && (
                  <span
                    style={{ left: `${left}%`, top: `calc(${top}% ${c.dy > 0 ? '-' : '+'} 7px)` }}
                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 font-mono-hud text-[7px] leading-none ${
                      c.friendly ? 'text-cyan-200' : 'text-amber-300'
                    }`}
                    aria-hidden="true"
                  >
                    {c.dy > 0 ? '▲' : '▼'}
                  </span>
                )}
              </Fragment>
            );
          })}
        </button>
        {hud.structureAlert && (
          <div className="mt-1.5 max-w-[180px]">
            <div className="font-mono-hud text-[10px] text-amber-200 hud-text-shadow">
              {hud.structureAlert.name} {hud.structureAlert.hpPct}%
            </div>
            <div className="h-1.5 w-full bg-black/60">
              <div
                className="h-full bg-amber-400"
                style={{ width: `${hud.structureAlert.hpPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Top-Center: Heading, Wingman Bar, Warnings, Boss Phase Bar, Radio */}
      <div className="fixed left-1/2 top-0 flex w-full max-w-[440px] -translate-x-1/2 flex-col items-center gap-1 safe-pad">
        <div className="font-mono-hud text-xs font-semibold tracking-widest text-cyan-200 hud-text-shadow">
          HDG {String(hud.headingDeg).padStart(3, '0')}°
        </div>

        {/* Compact Wingman Command Bar inside stack on sm+ (zero overlap with boss/radio) */}
        {hud.hasWingman && onWingmanCommand && (
          <div className="pointer-events-auto hidden items-center gap-1 sm:flex">
            {WINGMAN_CMDS.map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onWingmanCommand(cmd.id);
                }}
                className={`min-h-[24px] rounded border px-2 font-mono-hud text-[9px] font-semibold ${
                  hud.wingmanCommand === cmd.id
                    ? 'border-cyan-300 bg-cyan-500/35 text-white'
                    : 'border-slate-500/50 bg-[#081221]/80 text-cyan-200/90 hover:bg-[#132642]'
                }`}
              >
                {cmd.label}
              </button>
            ))}
          </div>
        )}

        {hud.incomingMissileWarning && (
          <div className="rounded border border-rose-400/80 bg-rose-950/85 px-3 py-0.5 font-display text-xs font-bold tracking-wider text-rose-200">
            MISSILE {hud.incomingMissileDistance}m · FLARE [F]
          </div>
        )}
        {hud.stalling && (
          <div className="rounded border border-amber-400/80 bg-amber-950/80 px-3 py-0.5 font-display text-xs font-bold tracking-wider text-amber-200">
            STALL WARNING
          </div>
        )}
        {hud.overspeed && !hud.stalling && (
          <div className="rounded border border-sky-300/70 bg-sky-950/70 px-3 py-0.5 font-mono-hud text-[10px] font-bold tracking-wider text-sky-200">
            AFTERBURNER · HIGH SPEED
          </div>
        )}
        {hud.inStormHazard && (
          <div className="rounded border border-cyan-300/70 bg-[#0b1f3a]/85 px-3 py-0.5 font-display text-xs font-semibold tracking-wider text-cyan-200">
            ION STORM HAZARD
          </div>
        )}
        {hud.lightningWarning && (
          <div className="rounded border border-sky-300/80 bg-sky-950/85 px-3 py-0.5 font-display text-xs font-bold tracking-wider text-sky-200">
            LIGHTNING DISCHARGE
          </div>
        )}
        {hud.ionInterference >= 0.35 && !hud.inStormHazard && (
          <div className="font-mono-hud text-[10px] font-semibold text-fuchsia-300 hud-text-shadow">
            SENSOR INTERFERENCE {Math.round(hud.ionInterference * 100)}%
          </div>
        )}
        {hud.selectedTarget?.bossPhase && (
          <div className="mt-1 mb-1 w-64 shrink-0 rounded border border-rose-400/55 bg-[#120b1c]/90 p-1.5">
            <div className="flex justify-between font-mono-hud text-[10px] font-semibold text-rose-200">
              <span>{hud.selectedTarget.callsign}</span>
              <span>PHASE {hud.selectedTarget.bossPhase} · {hud.selectedTarget.hpPct}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full bg-black/70">
              <div className="h-full bg-rose-500" style={{ width: `${hud.selectedTarget.hpPct}%` }} />
            </div>
            {hud.selectedTarget.shieldPct > 0 && (
              <div className="mt-0.5 h-1 w-full bg-black/70">
                <div className="h-full bg-fuchsia-400" style={{ width: `${hud.selectedTarget.shieldPct}%` }} />
              </div>
            )}
            {hud.selectedTarget.components && (
              <div className="mt-1 flex justify-between gap-2 font-mono-hud text-[9px] text-slate-300">
                {hud.selectedTarget.components.map((c) => (
                  <span key={c.id} className={c.destroyed ? 'text-slate-500 line-through' : 'text-amber-300'}>
                    {c.label.split(' ')[0]} {c.destroyed ? 'OFF' : `${c.hpPct}%`}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        {hud.killBanner && (
          <div className="shrink-0 font-display text-sm font-bold tracking-wider text-amber-300 hud-text-shadow">
            {hud.killBanner}
          </div>
        )}
        {hud.radioMessage && (
          <div className="mt-0.5 hidden max-w-sm shrink-0 rounded bg-[#081221]/65 px-2.5 py-0.5 text-center font-body text-xs text-cyan-50 sm:block hud-text-shadow">
            {hud.radioMessage}
          </div>
        )}
        {hud.tutorialHint && (
          <div className="mt-0.5 hidden shrink-0 whitespace-nowrap rounded bg-[#081221]/85 px-3 py-0.5 font-body text-[11px] text-amber-200 sm:block hud-text-shadow">
            {hud.tutorialHint}
          </div>
        )}
      </div>

      {/* Narrow portrait wingman bar positioned cleanly below top objectives, radar & structure bar */}
      {hud.hasWingman && onWingmanCommand && (
        <div className="pointer-events-auto fixed inset-x-0 top-[196px] flex justify-center gap-1 sm:hidden">
          {WINGMAN_CMDS.map((cmd) => (
            <button
              key={cmd.id}
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onWingmanCommand(cmd.id);
              }}
              className={`min-h-[28px] rounded border px-2.5 font-mono-hud text-[10px] font-semibold ${
                hud.wingmanCommand === cmd.id
                  ? 'border-cyan-300 bg-cyan-500/35 text-white'
                  : 'border-slate-500/50 bg-[#081221]/85 text-cyan-200/90 active:bg-[#132642]'
              }`}
            >
              {cmd.label}
            </button>
          ))}
        </div>
      )}

      {/* Top-Right: Utility Icon Controls */}
      <div className="pointer-events-auto fixed right-0 top-0 flex items-center gap-1.5 safe-pad">
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Switch camera mode (${CAMERA_LABELS[hud.cameraMode]})`}
          onClick={(e) => {
            e.currentTarget.blur();
            onCycleCamera();
          }}
          className="flex h-10 items-center gap-1 rounded border border-slate-500/50 bg-[#081221]/80 px-2.5 font-mono-hud text-[10px] font-semibold text-cyan-200 hover:bg-[#132642]"
        >
          <Camera className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{CAMERA_LABELS[hud.cameraMode]}</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="flex h-10 w-10 items-center justify-center rounded border border-slate-500/50 bg-[#081221]/80 text-slate-200 hover:bg-[#132642]"
        >
          {muted ? <VolumeX className="h-4 w-4 text-rose-300" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Restart mission"
          onClick={(e) => {
            e.currentTarget.blur();
            onRestart();
          }}
          className="hidden h-10 w-10 items-center justify-center rounded border border-slate-500/50 bg-[#081221]/80 text-slate-200 hover:bg-[#132642] sm:flex"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause mission"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          className="flex h-10 w-10 items-center justify-center rounded border border-cyan-400/50 bg-[#081221]/85 text-cyan-200 hover:bg-[#132642]"
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>

      {/* Performance readout: real frame time and adaptive render scale */}
      {showFps && (
        <div
          data-testid="hud-fps"
          title={`${hud.perf.renderer} | base ${hud.perf.baseRatio.toFixed(2)}x | ${hud.perf.autoScale ? 'auto' : 'fixed'} scale`}
          className="fixed right-0 top-12 safe-pad hidden font-mono-hud text-[10px] font-semibold hud-text-shadow sm:block"
        >
          <span className={fpsTone}>{fpsReady ? `${hud.perf.fps} FPS` : '-- FPS'}</span>
          <span className="text-slate-200/90"> · {fpsReady ? `${hud.perf.frameMs.toFixed(1)}ms` : '--'}</span>
          <span className="text-cyan-200/90"> · RES {Math.round(hud.perf.scale * 100)}%</span>
          <span className="text-slate-400"> · {hud.perf.tier.toUpperCase()}</span>
        </div>
      )}

      {/* Mid-Left Telemetry Strip (Airspeed / Throttle / G / Compact Radar & Vitals) */}
      <div className="fixed left-3 top-[46%] hidden -translate-y-1/2 flex-col items-start font-mono-hud lg:flex hud-text-shadow">
        <span className="text-[10px] font-semibold text-cyan-200">KTS</span>
        <span className="font-display text-2xl font-bold leading-none text-white" data-testid="hud-speed">
          {hud.speedKts}
        </span>
        <span className="mt-1 text-[10px] text-slate-100">M {hud.mach.toFixed(2)} · {hud.gLoad}G</span>
        <span className={`mt-1.5 text-[10px] font-semibold ${hud.afterburner ? 'text-amber-300' : 'text-cyan-200'}`}>
          THR {hud.throttlePct}%{hud.afterburner ? ' AB' : ''}
        </span>

        {/* Desktop tappable radar & vitals stacked in left column so all 3 cockpit MFDs stay unobstructed */}
        <div className="mt-3 flex flex-col gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Radar scope, tap to cycle target"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleTarget();
            }}
            className="pointer-events-auto relative h-16 w-16 shrink-0 overflow-hidden rounded-full border border-cyan-300/55 bg-[#061220]/85"
          >
            <div className="absolute inset-2 rounded-full border border-cyan-300/20" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-cyan-300/15" />
            <div className="absolute inset-x-0 top-1/2 h-px bg-cyan-300/15" />
            <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-200" />
            {hud.radarContacts.map((c) => {
              const left = 50 + c.dx * 44;
              const top = 50 + c.dz * 44;
              return (
                <Fragment key={c.id}>
                  <span
                    style={{
                      left: `${left}%`,
                      top: `${top}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
                      c.missile
                        ? 'h-1.5 w-1.5 bg-amber-400'
                        : c.friendly
                          ? 'h-2 w-2 bg-cyan-300'
                          : c.boss
                            ? 'h-2.5 w-2.5 border border-white bg-rose-500'
                            : c.selected
                              ? 'h-2 w-2 border border-white bg-fuchsia-400'
                              : 'h-1.5 w-1.5 bg-fuchsia-500'
                    }`}
                  />
                  {!c.missile && c.dy !== 0 && (
                    <span
                      style={{ left: `${left}%`, top: `calc(${top}% ${c.dy > 0 ? '-' : '+'} 7px)` }}
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 font-mono-hud text-[7px] leading-none ${
                        c.friendly ? 'text-cyan-200' : 'text-amber-300'
                      }`}
                      aria-hidden="true"
                    >
                      {c.dy > 0 ? '▲' : '▼'}
                    </span>
                  )}
                </Fragment>
              );
            })}
          </button>

          <div className="flex flex-col gap-1 rounded border border-slate-500/40 bg-[#081221]/80 px-2.5 py-1.5 text-[10px]">
            <div className="flex items-center gap-2.5">
              <div className="w-16">
                <div className="flex justify-between text-cyan-200">
                  <span>SHD</span>
                  <span>{hud.shieldPct}%</span>
                </div>
                <div className="h-1 w-full bg-black/75">
                  <div className="h-full bg-cyan-400" style={{ width: `${hud.shieldPct}%` }} />
                </div>
              </div>
              <div className="w-16">
                <div className="flex justify-between text-amber-200">
                  <span>HUL</span>
                  <span>{hud.hullPct}%</span>
                </div>
                <div className="h-1 w-full bg-black/75">
                  <div
                    className={`h-full ${hud.hullPct < 30 ? 'bg-rose-500' : 'bg-amber-400'}`}
                    style={{ width: `${hud.hullPct}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[9px] text-slate-100">
              <span className={hud.cannonOverheated ? 'text-rose-300' : ''}>
                GUN {hud.cannonOverheated ? 'HOT' : `${100 - hud.cannonHeatPct}%`}
              </span>
              <span className="text-fuchsia-300">MSL {hud.missiles}/{hud.maxMissiles}</span>
              <span className="text-cyan-300">ION {hud.ionChargePct}%</span>
              <span className="text-amber-300">FLR {hud.flares}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Mid-Right Telemetry Strip (Altitude / Target) */}
      <div className="fixed right-3 top-[46%] hidden -translate-y-1/2 flex-col items-end rounded bg-[#07111e]/35 px-2 py-1.5 font-mono-hud lg:flex hud-text-shadow">
        <span className="text-[10px] font-semibold text-cyan-200">ALT M</span>
        <span className="font-display text-2xl font-bold leading-none text-white" data-testid="hud-alt">
          {hud.altitudeM}
        </span>
        <span className="mt-1 text-[10px] text-white">
          AOA {hud.aoaDeg}° · VSI {hud.verticalSpeedMps >= 0 ? '+' : ''}{hud.verticalSpeedMps} · FUEL {hud.fuelPct}%
        </span>
        {hud.selectedTarget && !hud.selectedTarget.bossPhase && (
          <div className="mt-2 text-right text-[10px] text-fuchsia-100">
            <div className="font-semibold">{hud.selectedTarget.callsign} · {hud.selectedTarget.distance}m</div>
            <div className="text-slate-100">
              HP {hud.selectedTarget.hpPct}% · {hud.selectedTarget.maneuver.replaceAll('_', ' ')}
            </div>
            <div className="font-semibold text-cyan-200">
              TRK {Math.round(hud.selectedTarget.trackQuality * 100)}%
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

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

export function MenuDrawers({
  open,
  activeTab,
  profile,
  selectedMissionId,
  onClose,
  onTabChange,
  onSelectMission,
  onLaunchMission,
  onUpdateSettings,
  onBuyOrEquipUpgrade,
  onUnequipSlot,
  onSetCallsign,
  onCalibrateGyro,
  onRequestGyro,
  onResetProgress,
}: MenuDrawersProps) {
  if (!open) return null;

  const s = profile.settings;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060d18]/82 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded border border-slate-600/60 bg-[#0b1729] text-slate-100 shadow-2xl">
        {/* Header tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-700/80 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-1 overflow-x-auto touch-scroll">
            {(['operations', 'hangar', 'records', 'settings'] as MenuTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => onTabChange(tab)}
                className={`min-h-[40px] rounded px-3.5 py-2 font-display text-xs font-semibold capitalize tracking-wide whitespace-nowrap shrink-0 transition ${
                  activeTab === tab
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-300 hover:bg-slate-800/80'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden font-mono-hud text-xs text-amber-300 sm:inline">
              {profile.credits} CR
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="flex h-10 w-10 items-center justify-center rounded border border-slate-700 text-slate-300 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Content body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 touch-scroll" data-testid="menu-content">
          {activeTab === 'operations' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">Campaign Operations</h2>
                  <p className="text-xs text-slate-400">
                    Veyra Expanse theatre · 4 complete sorties
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded bg-[#07111e] p-1">
                  {(['pilot', 'ace', 'apex'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onUpdateSettings({ difficulty: d })}
                      className={`min-h-[34px] rounded px-3 text-xs font-semibold capitalize ${
                        s.difficulty === d ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {MISSIONS.map((m) => {
                  const rec = profile.missionRecords[m.id];
                  const selected = selectedMissionId === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col justify-between rounded border p-4 transition ${
                        selected
                          ? 'border-cyan-400/70 bg-[#10223b]'
                          : 'border-slate-700/80 bg-[#0d1c31]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                          <span className="font-mono-hud text-cyan-300">{m.code} · {m.durationLabel}</span>
                          <span className="font-semibold text-amber-300">{m.threatLevel}</span>
                        </div>
                        <h3 className="mt-1 font-display text-lg font-bold text-white">{m.title}</h3>
                        <p className="text-xs text-slate-400">{m.sector}</p>
                        <p className="mt-2 text-sm leading-relaxed text-slate-200">{m.briefing}</p>
                        <div className="mt-3 text-xs text-slate-400">
                          Best: <span className="font-mono-hud text-slate-100">{rec.bestScore}</span>
                          {rec.medal !== 'none' && (
                            <>
                              <span className="mx-1.5">·</span>
                              <span className="capitalize text-amber-300">{rec.medal} Medal</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="mt-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectMission(m.id)}
                          className={`min-h-[42px] flex-1 rounded border px-3 text-xs font-semibold ${
                            selected
                              ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                              : 'border-slate-600 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          {selected ? 'Selected' : 'Preview'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onLaunchMission(m.id)}
                          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Launch
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'hangar' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">VX-9 Wraith Loadout</h2>
                  <p className="text-xs text-slate-400">Every upgrade carries an explicit performance trade-off.</p>
                </div>
                <span className="font-mono-hud text-sm font-semibold text-amber-300">
                  Available: {profile.credits} CR
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {UPGRADES.map((u) => {
                  const owned = profile.unlockedUpgrades.includes(u.id);
                  const equipped = profile.equippedUpgrades[u.slot] === u.id;
                  const canAfford = profile.credits >= u.cost;
                  return (
                    <div
                      key={u.id}
                      className={`flex flex-col justify-between rounded border p-4 ${
                        equipped ? 'border-cyan-400 bg-[#10243f]' : 'border-slate-700/80 bg-[#0d1c31]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>{SLOT_LABELS[u.slot]}</span>
                          <span className="font-mono-hud text-amber-300">{owned ? 'Owned' : `${u.cost} CR`}</span>
                        </div>
                        <h3 className="mt-1 font-display text-base font-bold text-white">{u.name}</h3>
                        <p className="mt-1 text-sm text-cyan-100">{u.summary}</p>
                        <p className="mt-1 text-xs text-amber-200/90">{u.tradeoff}</p>
                      </div>
                      <div className="mt-3 flex gap-2">
                        {equipped ? (
                          <button
                            type="button"
                            onClick={() => onUnequipSlot(u.slot)}
                            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded border border-cyan-400/60 bg-cyan-500/20 text-xs font-semibold text-cyan-100"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Equipped (Remove)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!owned && !canAfford}
                            onClick={() => onBuyOrEquipUpgrade(u.id)}
                            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded bg-amber-500 text-xs font-bold text-slate-950 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                          >
                            {owned ? 'Equip' : `Purchase (${u.cost} CR)`}
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'records' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-700/70 pb-4">
                <div>
                  <label htmlFor="pilot-callsign" className="block text-xs text-slate-400">
                    Pilot Callsign
                  </label>
                  <input
                    id="pilot-callsign"
                    type="text"
                    maxLength={16}
                    value={profile.callsign}
                    onChange={(e) => onSetCallsign(e.target.value)}
                    className="mt-1 w-56 rounded border border-slate-600 bg-[#07111e] px-3 py-2 font-mono-hud text-sm font-semibold text-white"
                  />
                </div>
                <div className="flex gap-6 font-mono-hud text-sm">
                  <div>
                    <div className="text-[11px] text-slate-400">Sorties</div>
                    <div className="text-lg font-bold text-white">{profile.totalSorties}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Kills</div>
                    <div className="text-lg font-bold text-cyan-300">{profile.totalKills}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Credits</div>
                    <div className="text-lg font-bold text-amber-300">{profile.credits}</div>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-800">
                {MISSIONS.map((m) => {
                  const rec = profile.missionRecords[m.id];
                  return (
                    <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                      <div>
                        <span className="font-mono-hud text-xs text-cyan-300">{m.code}</span>
                        <span className="ml-2 font-display font-semibold text-white">{m.title}</span>
                      </div>
                      <div className="flex items-center gap-4 font-mono-hud text-xs">
                        <span className="text-slate-300">Best: {rec.bestScore}</span>
                        <span className="text-slate-400">
                          Time: {rec.bestTimeSec !== null ? `${rec.bestTimeSec}s` : '-'}
                        </span>
                        <span className="inline-flex items-center gap-1 capitalize text-amber-300">
                          <Award className="h-3.5 w-3.5" />
                          {rec.medal}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onResetProgress}
                className="inline-flex min-h-[40px] items-center gap-2 rounded border border-rose-500/40 px-3.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Local Pilot Profile
              </button>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-4">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
                  <Sliders className="h-4 w-4 text-cyan-300" />
                  Controls & Mobile Ergonomics
                </h3>
                <label className="block text-xs text-slate-300">
                  Steering Sensitivity ({s.sensitivity.toFixed(2)}x)
                  <input
                    type="range"
                    min="0.5"
                    max="1.8"
                    step="0.05"
                    value={s.sensitivity}
                    onChange={(e) => onUpdateSettings({ sensitivity: Number(e.target.value) })}
                    className="mt-1 w-full accent-cyan-400"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Stick Dead Zone ({Math.round(s.deadZone * 100)}%)
                  <input
                    type="range"
                    min="0.02"
                    max="0.25"
                    step="0.01"
                    value={s.deadZone}
                    onChange={(e) => onUpdateSettings({ deadZone: Number(e.target.value) })}
                    className="mt-1 w-full accent-cyan-400"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Touch Button Scale ({Math.round(s.buttonScale * 100)}%)
                  <input
                    type="range"
                    min="0.8"
                    max="1.35"
                    step="0.05"
                    value={s.buttonScale}
                    onChange={(e) => onUpdateSettings({ buttonScale: Number(e.target.value) })}
                    className="mt-1 w-full accent-cyan-400"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Control Opacity ({Math.round((s.controlOpacity ?? 0.9) * 100)}%)
                  <input
                    type="range"
                    min="0.45"
                    max="1.0"
                    step="0.05"
                    value={s.controlOpacity ?? 0.9}
                    onChange={(e) => onUpdateSettings({ controlOpacity: Number(e.target.value) })}
                    className="mt-1 w-full accent-cyan-400"
                  />
                </label>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ handedness: s.handedness === 'right' ? 'left' : 'right' })}
                    className="min-h-[38px] rounded border border-slate-600 px-3 text-slate-100"
                  >
                    Handedness: {s.handedness}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        showTouchControls:
                          s.showTouchControls === 'auto'
                            ? 'always'
                            : s.showTouchControls === 'always'
                              ? 'off'
                              : 'auto',
                      })
                    }
                    className="min-h-[38px] rounded border border-slate-600 px-3 text-slate-100"
                  >
                    Touch HUD: {s.showTouchControls}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!s.gyroEnabled && onRequestGyro) {
                        const granted = await onRequestGyro();
                        if (!granted) return;
                      }
                      onUpdateSettings({ gyroEnabled: !s.gyroEnabled });
                    }}
                    className={`min-h-[38px] rounded border px-3 ${
                      s.gyroEnabled ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200' : 'border-slate-600 text-slate-300'
                    }`}
                  >
                    Gyroscope: {s.gyroEnabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={onCalibrateGyro}
                    className="min-h-[38px] rounded border border-slate-600 px-3 text-slate-200"
                  >
                    Calibrate Gyro
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
                  <Shield className="h-4 w-4 text-cyan-300" />
                  Flight Assists, Graphics & Audio
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {(
                    [
                      ['mouseSteer', 'Mouse Steering'],
                      ['coordinatedTurn', 'Coordinated Turn'],
                      ['autoLevel', 'Auto-Level'],
                      ['aimAssist', 'Aim Assist'],
                      ['stallProtect', 'Stall Protect'],
                      ['invertPitch', 'Invert Pitch'],
                      ['hapticsEnabled', 'Haptics'],
                      ['musicEnabled', 'Music Bed'],
                      ['dynamicResolution', 'Adaptive Res'],
                      ['showFps', 'FPS Counter'],
                      ['reducedMotion', 'Reduced Motion'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onUpdateSettings({ [key]: !s[key] })}
                      className={`min-h-[38px] rounded border px-2.5 text-left ${
                        s[key]
                          ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-100'
                          : 'border-slate-700 text-slate-400'
                      }`}
                    >
                      {label}: {s[key] ? 'On' : 'Off'}
                    </button>
                  ))}
                </div>

                <div>
                  <span className="block text-xs text-slate-300 mb-1">Graphics Preset</span>
                  <div className="flex gap-1.5">
                    {(['performance', 'balanced', 'high'] as QualityPreset[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onUpdateSettings({ quality: q })}
                        className={`min-h-[38px] flex-1 rounded border text-xs font-semibold capitalize ${
                          s.quality === q ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-700 text-slate-300'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs text-slate-300 mb-1">Default Camera View</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(['cockpit', 'chase', 'wing', 'tactical', 'orbit'] as CameraMode[]).map((cm) => (
                      <button
                        key={cm}
                        type="button"
                        onClick={() => onUpdateSettings({ cameraMode: cm })}
                        className={`min-h-[36px] rounded border px-2.5 text-xs capitalize ${
                          s.cameraMode === cm ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200' : 'border-slate-700 text-slate-300'
                        }`}
                      >
                        {cm}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block text-xs text-slate-300">
                  Master Volume ({Math.round(s.audioVolume * 100)}%)
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={s.audioVolume}
                    onChange={(e) => onUpdateSettings({ audioVolume: Number(e.target.value) })}
                    className="mt-1 w-full accent-cyan-400"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

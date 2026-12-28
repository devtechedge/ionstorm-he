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

function safeSetPointerCapture(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore NotFoundError on synthetic or already-ended pointers
  }
}

export function TouchControls({
  settings,
  hud,
  onStickChange,
  onThrottleChange,
  onBrakeChange,
  onCannonChange,
  onAction,
}: TouchControlsProps) {
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const stickPointerId = useRef<number | null>(null);
  const stickOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const throttleRef = useRef<HTMLDivElement>(null);
  const throttlePointerId = useRef<number | null>(null);
  const brakePointerId = useRef<number | null>(null);
  const cannonPointerId = useRef<number | null>(null);
  const [throttlePct, setThrottlePct] = useState(68);
  const [throttleDragging, setThrottleDragging] = useState(false);
  // While the rail is not being dragged it mirrors the real aircraft throttle from the HUD,
  // so keyboard/gamepad inputs and mission restarts can never leave a stale percentage shown.
  const displayThrottle = throttleDragging ? throttlePct : (hud?.throttlePct ?? throttlePct);

  useEffect(() => {
    const update = () => {
      const coarse = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
      const compact = window.innerWidth <= 940;
      setIsTouchDevice(coarse || compact);
    };
    const timer = window.setTimeout(update, 0);
    window.addEventListener('resize', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', update);
    };
  }, []);

  const visible =
    settings.showTouchControls === 'always' ||
    (settings.showTouchControls === 'auto' && isTouchDevice);

  if (!visible) return null;

  const isLeftHanded = settings.handedness === 'left';
  const scale = settings.buttonScale;
  const controlOpacity = settings.controlOpacity ?? 0.9;
  const primarySize = Math.round(64 * scale);
  const subSize = Math.round(50 * scale);

  const updateStick = (cx: number, cy: number) => {
    const maxR = 46;
    const dx = cx - stickOrigin.current.x;
    const dy = cy - stickOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const nx = dist > 0.001 ? (dx / dist) * clamped : 0;
    const ny = dist > 0.001 ? (dy / dist) * clamped : 0;
    onStickChange(nx / maxR, ny / maxR);
    setKnob({ x: nx, y: ny, active: true });
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== null) return;
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    stickPointerId.current = e.pointerId;
    // Floating thumb origin: deflection is measured from where the finger lands, so the
    // controls start neutral instead of snapping to full deflection near the pad rim.
    stickOrigin.current = { x: e.clientX, y: e.clientY };
    onStickChange(0, 0);
    setKnob({ x: 0, y: 0, active: true });
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    stickPointerId.current = null;
    onStickChange(0, 0);
    setKnob({ x: 0, y: 0, active: false });
  };

  const updateThrottle = (clientY: number) => {
    const el = throttleRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const val = 0.1 + ratio * 1.1;
    onThrottleChange(val, val > 1.0);
    setThrottlePct(Math.round(val * 100));
  };

  const stickBlock = (
    <div
      className={`pointer-events-auto flex items-end gap-3 ${isLeftHanded ? 'flex-row-reverse' : 'flex-row'}`}
    >
      {/* Throttle rail with afterburner detent */}
      <div
        ref={throttleRef}
        role="slider"
        aria-label="Throttle and afterburner"
        aria-valuemin={10}
        aria-valuemax={120}
        aria-valuenow={displayThrottle}
        tabIndex={-1}
        onPointerDown={(e) => {
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          throttlePointerId.current = e.pointerId;
          setThrottleDragging(true);
          updateThrottle(e.clientY);
        }}
        onPointerMove={(e) => {
          if (throttlePointerId.current === e.pointerId) updateThrottle(e.clientY);
        }}
        onPointerUp={(e) => {
          if (throttlePointerId.current !== e.pointerId) return;
          throttlePointerId.current = null;
          setThrottleDragging(false);
        }}
        onPointerCancel={() => {
          throttlePointerId.current = null;
          setThrottleDragging(false);
        }}
        onLostPointerCapture={() => {
          throttlePointerId.current = null;
          setThrottleDragging(false);
        }}
        className="relative flex h-36 w-12 flex-col justify-end overflow-hidden rounded border border-cyan-300/35 bg-[#081221]/70 touch-game"
      >
        <div
          className="absolute inset-x-0 top-[18%] h-[2px] bg-amber-400/80"
          aria-hidden="true"
        />
        <span className="pointer-events-none absolute top-1 inset-x-0 text-center font-mono-hud text-[9px] font-semibold text-amber-300">
          AB
        </span>
        <div
          className="w-full transition-colors"
          style={{
            height: `${Math.min(100, (displayThrottle / 120) * 100)}%`,
            backgroundColor: displayThrottle > 100 ? 'rgba(245, 165, 36, 0.72)' : 'rgba(34, 211, 238, 0.55)',
          }}
        />
        <span className="pointer-events-none absolute bottom-1 inset-x-0 text-center font-mono-hud text-[10px] font-semibold text-white hud-text-shadow">
          {displayThrottle}%
        </span>
      </div>

      {/* Airbrake hold button next to throttle */}
      <button
        type="button"
        aria-label="Hold airbrake"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          if (brakePointerId.current !== null) return;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          brakePointerId.current = e.pointerId;
          onBrakeChange(true);
        }}
        onPointerUp={(e) => {
          if (brakePointerId.current !== e.pointerId) return;
          brakePointerId.current = null;
          onBrakeChange(false);
        }}
        onPointerCancel={(e) => {
          if (brakePointerId.current !== e.pointerId) return;
          brakePointerId.current = null;
          onBrakeChange(false);
        }}
        onLostPointerCapture={(e) => {
          if (brakePointerId.current !== e.pointerId) return;
          brakePointerId.current = null;
          onBrakeChange(false);
        }}
        className="flex h-12 w-11 flex-col items-center justify-center rounded border border-amber-400/45 bg-[#12161f]/80 font-mono-hud text-[9px] font-semibold text-amber-200 active:bg-amber-500/40 touch-game"
      >
        <span>BRK</span>
      </button>

      {/* Virtual flight stick */}
      <div
        aria-label="Flight control stick"
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        onLostPointerCapture={handleStickUp}
        className="relative flex h-32 w-32 items-center justify-center rounded-full border border-cyan-300/40 bg-[#081221]/55 touch-game"
      >
        <div className="h-16 w-16 rounded-full border border-cyan-300/20" aria-hidden="true" />
        <div
          className="absolute flex h-12 w-12 items-center justify-center rounded-full border-2 border-cyan-300/90 bg-cyan-400/30"
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
            backgroundColor: knob.active ? 'rgba(34, 211, 238, 0.52)' : 'rgba(34, 211, 238, 0.25)',
          }}
        >
          <span className="h-2 w-2 rounded-full bg-cyan-100" />
        </div>
      </div>
    </div>
  );

  const actionCluster = (
    <div className="pointer-events-auto grid grid-cols-3 items-end gap-2 touch-none">
      <button
        type="button"
        aria-label="Cycle target"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          onAction('cycle');
        }}
        style={{ width: subSize, height: subSize }}
        className="flex flex-col items-center justify-center rounded border border-slate-400/40 bg-[#0a1728]/75 text-slate-100 active:bg-cyan-500/40"
      >
        <Target className="h-4 w-4 text-cyan-300" />
        <span className="font-mono-hud text-[9px] mt-0.5">TGT</span>
      </button>

      <button
        type="button"
        aria-label="Deploy flare decoys"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          onAction('flare');
        }}
        style={{ width: subSize, height: subSize }}
        className="flex flex-col items-center justify-center rounded border border-amber-400/50 bg-[#1a1510]/80 text-amber-200 active:bg-amber-500/40"
      >
        <Sparkles className="h-4 w-4 text-amber-300" />
        <span className="font-mono-hud text-[9px] mt-0.5">FLR {hud?.flares ?? 0}</span>
      </button>

      <button
        type="button"
        aria-label="Activate shield burst"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          onAction('shield');
        }}
        style={{ width: subSize, height: subSize }}
        className="flex flex-col items-center justify-center rounded border border-sky-400/45 bg-[#0a1a2e]/80 text-sky-200 active:bg-sky-500/40"
      >
        <Shield className="h-4 w-4 text-sky-300" />
        <span className="font-mono-hud text-[9px] mt-0.5">
          {hud && hud.shieldBurstCooldown > 0 ? `${Math.ceil(hud.shieldBurstCooldown)}s` : 'SHD'}
        </span>
      </button>

      <button
        type="button"
        aria-label="Fire charged ion pulse"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          onAction('ion');
        }}
        style={{ width: subSize, height: subSize }}
        className="flex flex-col items-center justify-center rounded border border-cyan-300/60 bg-[#082235]/85 text-cyan-200 active:bg-cyan-400/50"
      >
        <Zap className="h-4 w-4 text-cyan-300" />
        <span className="font-mono-hud text-[9px] mt-0.5">{hud?.ionChargePct ?? 100}%</span>
      </button>

      <button
        type="button"
        aria-label="Launch guided missile"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          onAction('missile');
        }}
        style={{ width: primarySize, height: primarySize }}
        className={`flex flex-col items-center justify-center rounded-full border-2 font-semibold ${
          hud?.lockStatus === 'locked'
            ? 'border-fuchsia-400 bg-fuchsia-500/35 text-white'
            : 'border-amber-400/70 bg-[#1a1814]/80 text-amber-200'
        } active:scale-95`}
      >
        <Flame className="h-5 w-5" />
        <span className="font-mono-hud text-[10px] mt-0.5">MSL {hud?.missiles ?? 0}</span>
      </button>

      <button
        type="button"
        aria-label="Fire nose cannon"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          if (cannonPointerId.current !== null) return;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          cannonPointerId.current = e.pointerId;
          onCannonChange(true);
        }}
        onPointerUp={(e) => {
          if (cannonPointerId.current !== e.pointerId) return;
          cannonPointerId.current = null;
          onCannonChange(false);
        }}
        onPointerCancel={(e) => {
          if (cannonPointerId.current !== e.pointerId) return;
          cannonPointerId.current = null;
          onCannonChange(false);
        }}
        onLostPointerCapture={(e) => {
          if (cannonPointerId.current !== e.pointerId) return;
          cannonPointerId.current = null;
          onCannonChange(false);
        }}
        style={{ width: primarySize, height: primarySize }}
        className="flex flex-col items-center justify-center rounded-full border-2 border-cyan-300 bg-cyan-500/30 text-white active:bg-cyan-400/60"
      >
        <Crosshair className="h-6 w-6" />
        <span className="font-mono-hud text-[10px] mt-0.5">FIRE</span>
      </button>
    </div>
  );

  return (
    <div
      style={{ opacity: controlOpacity }}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between safe-pad ${
        isLeftHanded ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {stickBlock}
      {actionCluster}
    </div>
  );
}

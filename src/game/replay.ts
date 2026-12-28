import { clamp, quatSlerp } from './flight';
import type {
  EnemyArchetype,
  ProjectileEntity,
  Quat,
  ReplayCameraMode,
  ReplayEvent,
  ReplayUiState,
  Vec3,
} from './types';

export interface ReplayEntitySnap {
  id: string;
  archetype: EnemyArchetype;
  isFriendly: boolean;
  pos: Vec3;
  quat: Quat;
  hpRatio: number;
  shieldRatio: number;
  cloakActive: boolean;
  bossPhase: 1 | 2 | 3;
  destroyedComponentIds: string[];
  koTimer: number;
}

export interface ReplayMissileSnap {
  id: number;
  friendly: boolean;
  pos: Vec3;
  quat: Quat;
  spoofed: boolean;
}

export interface ReplayProjectileSnap {
  id: number;
  kind: ProjectileEntity['kind'];
  friendly: boolean;
  pos: Vec3;
  vel: Vec3;
}

export interface ReplayStructureSnap {
  id: string;
  destroyed: boolean;
  hpRatio: number;
}

export interface ReplayFrame {
  timeSec: number;
  playerPos: Vec3;
  playerQuat: Quat;
  afterburner: boolean;
  rollInput: number;
  pitchInput: number;
  yawInput: number;
  throttle: number;
  hullRatio: number;
  shieldRatio: number;
  enemies: ReplayEntitySnap[];
  missiles: ReplayMissileSnap[];
  projectiles: ReplayProjectileSnap[];
  structures: ReplayStructureSnap[];
}

export const REPLAY_MAX_FRAMES = 450; // ~30s at 15 Hz (bounded memory)
export const REPLAY_RECORD_INTERVAL_SEC = 1 / 15;
export const REPLAY_MAX_EVENTS = 64;
export const REPLAY_MAX_PROJECTILES_PER_FRAME = 28;
export const REPLAY_KO_TUMBLE_SEC = 0.42;

/**
 * Reconstructs the KO tumble from a recorded `koTimer`: zero while the craft is alive,
 * then rolling and sinking proportionally to how much of the KO timer has already elapsed
 * (a freshly destroyed craft starts upright; it has rolled furthest just before removal).
 */
export function computeReplayKoTumble(
  koTimer: number,
  maxKoDuration = REPLAY_KO_TUMBLE_SEC
): { rollRad: number; pitchRad: number; sinkMeters: number } {
  if (koTimer <= 0) return { rollRad: 0, pitchRad: 0, sinkMeters: 0 };
  const duration = Math.max(maxKoDuration, 0.01);
  const progress = clamp((duration - koTimer) / duration, 0, 1);
  return {
    rollRad: progress * 2.4,
    pitchRad: progress * 1.1,
    sinkMeters: progress * 6,
  };
}

/**
 * Memory-bounded ring-buffer combat recorder with independent reconstruction
 * of player, enemies, destroyed boss components, wingman, missiles, projectiles,
 * structures, scrubbing, variable speed, camera selection, and combat event markers.
 */
export class ReplayRecorder {
  private frames: ReplayFrame[] = [];
  private events: ReplayEvent[] = [];
  private recordAccum = 0;

  public active = false;
  public playing = false;
  public playheadSec = 0;
  public speed = 1.0;
  public camera: ReplayCameraMode = 'chase';

  public reset(): void {
    this.frames = [];
    this.events = [];
    this.recordAccum = 0;
    this.active = false;
    this.playing = false;
    this.playheadSec = 0;
    this.speed = 1.0;
  }

  public recordEvent(timeSec: number, kind: ReplayEvent['kind'], label: string): void {
    this.events.push({ timeSec, kind, label });
    if (this.events.length > REPLAY_MAX_EVENTS) {
      this.events.shift();
    }
  }

  public maybeRecordFrame(dt: number, buildFrame: () => ReplayFrame): void {
    this.recordAccum += dt;
    if (this.recordAccum < REPLAY_RECORD_INTERVAL_SEC) return;
    this.recordAccum -= REPLAY_RECORD_INTERVAL_SEC;

    const frame = buildFrame();
    if (frame.projectiles.length > REPLAY_MAX_PROJECTILES_PER_FRAME) {
      frame.projectiles = frame.projectiles.slice(0, REPLAY_MAX_PROJECTILES_PER_FRAME);
    }
    this.frames.push(frame);
    if (this.frames.length > REPLAY_MAX_FRAMES) {
      this.frames.shift();
      // Drop events older than earliest frame in ring buffer
      const minTime = this.frames[0]?.timeSec ?? 0;
      while (this.events.length > 0 && this.events[0].timeSec < minTime) {
        this.events.shift();
      }
    }
  }

  public getFrameCount(): number {
    return this.frames.length;
  }

  public hasData(): boolean {
    return this.frames.length >= 2;
  }

  public getStartTime(): number {
    return this.frames[0]?.timeSec ?? 0;
  }

  public getEndTime(): number {
    return this.frames[this.frames.length - 1]?.timeSec ?? 0;
  }

  public getDuration(): number {
    return Math.max(0, this.getEndTime() - this.getStartTime());
  }

  public startPlayback(): boolean {
    if (!this.hasData()) return false;
    this.active = true;
    this.playing = true;
    this.playheadSec = this.getStartTime();
    return true;
  }

  public stopPlayback(): void {
    this.active = false;
    this.playing = false;
  }

  public setScrubNormalized(ratio: number): void {
    const start = this.getStartTime();
    const dur = this.getDuration();
    this.playheadSec = start + clamp(ratio, 0, 1) * dur;
  }

  public jumpToTime(timeSec: number): void {
    this.playheadSec = clamp(timeSec, this.getStartTime(), this.getEndTime());
  }

  public stepPlayback(dt: number): ReplayFrame | null {
    if (!this.hasData()) return null;
    if (this.playing) {
      this.playheadSec += dt * this.speed;
      if (this.playheadSec >= this.getEndTime()) {
        this.playheadSec = this.getStartTime();
      }
    }
    return this.sampleInterpolated(this.playheadSec);
  }

  public sampleInterpolated(timeSec: number): ReplayFrame | null {
    const len = this.frames.length;
    if (len === 0) return null;
    if (len === 1 || timeSec <= this.frames[0].timeSec) return this.frames[0];
    if (timeSec >= this.frames[len - 1].timeSec) return this.frames[len - 1];

    let hi = 1;
    while (hi < len && this.frames[hi].timeSec < timeSec) hi++;
    const a = this.frames[hi - 1];
    const b = this.frames[hi];
    const span = Math.max(1e-5, b.timeSec - a.timeSec);
    const t = clamp((timeSec - a.timeSec) / span, 0, 1);

    const bById = new Map<string, ReplayEntitySnap>();
    for (let i = 0; i < b.enemies.length; i++) bById.set(b.enemies[i].id, b.enemies[i]);

    const enemies: ReplayEntitySnap[] = a.enemies.map((ea) => {
      const eb = bById.get(ea.id);
      if (!eb) return ea;
      return {
        ...ea,
        pos: {
          x: ea.pos.x + (eb.pos.x - ea.pos.x) * t,
          y: ea.pos.y + (eb.pos.y - ea.pos.y) * t,
          z: ea.pos.z + (eb.pos.z - ea.pos.z) * t,
        },
        quat: quatSlerp(ea.quat, eb.quat, t),
        hpRatio: ea.hpRatio + (eb.hpRatio - ea.hpRatio) * t,
        shieldRatio: ea.shieldRatio + (eb.shieldRatio - ea.shieldRatio) * t,
        bossPhase: t >= 0.5 ? eb.bossPhase : ea.bossPhase,
        destroyedComponentIds: t >= 0.5 ? eb.destroyedComponentIds : ea.destroyedComponentIds,
      };
    });

    const bmById = new Map<number, ReplayMissileSnap>();
    for (let i = 0; i < b.missiles.length; i++) bmById.set(b.missiles[i].id, b.missiles[i]);

    const missiles: ReplayMissileSnap[] = a.missiles.map((ma) => {
      const mb = bmById.get(ma.id);
      if (!mb) return ma;
      return {
        ...ma,
        pos: {
          x: ma.pos.x + (mb.pos.x - ma.pos.x) * t,
          y: ma.pos.y + (mb.pos.y - ma.pos.y) * t,
          z: ma.pos.z + (mb.pos.z - ma.pos.z) * t,
        },
        quat: quatSlerp(ma.quat, mb.quat, t),
        spoofed: mb.spoofed || ma.spoofed,
      };
    });

    const bpById = new Map<number, ReplayProjectileSnap>();
    for (let i = 0; i < b.projectiles.length; i++) bpById.set(b.projectiles[i].id, b.projectiles[i]);

    const projectiles: ReplayProjectileSnap[] = a.projectiles.map((pa) => {
      const pb = bpById.get(pa.id);
      if (!pb) {
        return {
          ...pa,
          pos: {
            x: pa.pos.x + pa.vel.x * span * t,
            y: pa.pos.y + pa.vel.y * span * t,
            z: pa.pos.z + pa.vel.z * span * t,
          },
        };
      }
      return {
        ...pa,
        pos: {
          x: pa.pos.x + (pb.pos.x - pa.pos.x) * t,
          y: pa.pos.y + (pb.pos.y - pa.pos.y) * t,
          z: pa.pos.z + (pb.pos.z - pa.pos.z) * t,
        },
      };
    });

    return {
      timeSec,
      playerPos: {
        x: a.playerPos.x + (b.playerPos.x - a.playerPos.x) * t,
        y: a.playerPos.y + (b.playerPos.y - a.playerPos.y) * t,
        z: a.playerPos.z + (b.playerPos.z - a.playerPos.z) * t,
      },
      playerQuat: quatSlerp(a.playerQuat, b.playerQuat, t),
      afterburner: t >= 0.5 ? b.afterburner : a.afterburner,
      rollInput: a.rollInput + (b.rollInput - a.rollInput) * t,
      pitchInput: a.pitchInput + (b.pitchInput - a.pitchInput) * t,
      yawInput: a.yawInput + (b.yawInput - a.yawInput) * t,
      throttle: a.throttle + (b.throttle - a.throttle) * t,
      hullRatio: a.hullRatio + (b.hullRatio - a.hullRatio) * t,
      shieldRatio: a.shieldRatio + (b.shieldRatio - a.shieldRatio) * t,
      enemies,
      missiles,
      projectiles,
      structures: t >= 0.5 ? b.structures : a.structures,
    };
  }

  public getUiState(): ReplayUiState {
    const start = this.getStartTime();
    return {
      active: this.active,
      playing: this.playing,
      timeSec: Math.max(0, this.playheadSec - start),
      durationSec: this.getDuration(),
      speed: this.speed,
      camera: this.camera,
      events: this.events.map((e) => ({ ...e, timeSec: Math.max(0, e.timeSec - start) })),
    };
  }
}

import { clamp, quatSlerp } from './flight';
import type {
  EnemyArchetype,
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
}

export interface ReplayMissileSnap {
  id: number;
  friendly: boolean;
  pos: Vec3;
  quat: Quat;
}

export interface ReplayFrame {
  timeSec: number;
  playerPos: Vec3;
  playerQuat: Quat;
  afterburner: boolean;
  rollInput: number;
  pitchInput: number;
  throttle: number;
  enemies: ReplayEntitySnap[];
  missiles: ReplayMissileSnap[];
}

export const REPLAY_MAX_FRAMES = 450; // ~30s at 15 Hz (bounded memory)
export const REPLAY_RECORD_INTERVAL_SEC = 1 / 15;
export const REPLAY_MAX_EVENTS = 64;

/**
 * Memory-bounded ring-buffer flight & combat recorder with independent playback,
 * scrubbing, variable speed, camera selection, and discrete combat event markers.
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
      afterburner: a.afterburner,
      rollInput: a.rollInput + (b.rollInput - a.rollInput) * t,
      pitchInput: a.pitchInput + (b.pitchInput - a.pitchInput) * t,
      throttle: a.throttle + (b.throttle - a.throttle) * t,
      enemies,
      missiles: a.missiles,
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

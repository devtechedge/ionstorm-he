/**
 * Procedural Web Audio synthesizer for IONSTORM: SKYFRONT.
 * Zero external audio files - every sound is synthesized live.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private musicOsc: OscillatorNode | null = null;
  private lockBeepTimer = 0;
  private warningTimer = 0;
  private volume = 0.72;
  private muted = false;
  private musicEnabled = true;
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Continuous jet turbine synth
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 280;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 68;
      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 34;

      this.engineOsc.connect(engineFilter);
      this.engineSubOsc.connect(engineFilter);
      engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();
      this.engineSubOsc.start();

      // Filtered white noise for wind & afterburner rush
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;
      noiseSource.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 420;
      this.windFilter.Q.value = 0.8;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      noiseSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      noiseSource.start();

      // Low atmospheric synth drone (music bed)
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      const musicFilter = this.ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 240;
      this.musicOsc = this.ctx.createOscillator();
      this.musicOsc.type = 'sawtooth';
      this.musicOsc.frequency.value = 55; // A1 cobalt pulse
      this.musicOsc.connect(musicFilter);
      musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.masterGain);
      this.musicOsc.start();

      this.unlocked = true;
    } catch {
      // Ignore Web Audio blocks
    }
  }

  public setConfig(volume: number, muted: boolean, musicEnabled: boolean): void {
    this.volume = volume;
    this.muted = muted;
    this.musicEnabled = musicEnabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.04);
    }
  }

  public updateContinuous(
    active: boolean,
    speedNorm: number,
    afterburner: boolean,
    lockStatus: 'none' | 'acquiring' | 'locked' | 'lost',
    incomingMissile: boolean,
    dt: number
  ): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.windGain || !this.windFilter || !this.musicGain) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      this.musicGain.gain.setTargetAtTime(0, now, 0.2);
      return;
    }

    const basePitch = 56 + speedNorm * 66 + (afterburner ? 24 : 0);
    this.engineOsc.frequency.setTargetAtTime(basePitch, now, 0.06);
    this.engineSubOsc.frequency.setTargetAtTime(basePitch * 0.5, now, 0.06);
    this.engineGain.gain.setTargetAtTime(afterburner ? 0.14 : 0.08 + speedNorm * 0.04, now, 0.06);

    this.windFilter.frequency.setTargetAtTime(afterburner ? 980 : 320 + speedNorm * 580, now, 0.08);
    this.windGain.gain.setTargetAtTime(afterburner ? 0.18 : 0.03 + speedNorm * 0.06, now, 0.08);

    this.musicGain.gain.setTargetAtTime(this.musicEnabled ? 0.045 : 0, now, 0.25);

    // Lock-on tones
    this.lockBeepTimer -= dt;
    if (lockStatus === 'locked' && this.lockBeepTimer <= 0) {
      this.playTone(1380, 0.08, 'sine', 0.11);
      this.lockBeepTimer = 0.14;
    } else if (lockStatus === 'acquiring' && this.lockBeepTimer <= 0) {
      this.playTone(760, 0.06, 'sine', 0.06);
      this.lockBeepTimer = 0.34;
    }

    // Incoming missile warning
    this.warningTimer -= dt;
    if (incomingMissile && this.warningTimer <= 0) {
      this.playTone(980, 0.09, 'triangle', 0.15);
      this.playTone(620, 0.09, 'triangle', 0.11, 0.11);
      this.warningTimer = 0.42;
    }
  }

  private playTone(freq: number, duration: number, type: OscillatorType, gainAmt: number, delay = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainAmt, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(duration: number, filterFreq: number, gainAmt: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.max(128, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainAmt, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playCannon(): void {
    const jitter = 0.92 + Math.random() * 0.16;
    this.playTone(175 * jitter, 0.055, 'sawtooth', 0.1);
    this.playNoiseBurst(0.045, 1600 * jitter, 0.09);
  }

  public playIon(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.34);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playMissileLaunch(): void {
    this.playNoiseBurst(0.42, 680, 0.2);
    this.playTone(320, 0.18, 'triangle', 0.11);
  }

  public playFlare(): void {
    this.playNoiseBurst(0.22, 2400, 0.14);
    this.playTone(880, 0.08, 'sine', 0.08);
  }

  public playHit(shielded: boolean): void {
    if (shielded) {
      this.playTone(1120 + Math.random() * 140, 0.06, 'sine', 0.09);
    } else {
      this.playTone(420 + Math.random() * 90, 0.05, 'square', 0.08);
    }
  }

  public playExplosion(heavy = false): void {
    this.playNoiseBurst(heavy ? 0.95 : 0.45, heavy ? 220 : 380, heavy ? 0.3 : 0.22);
    this.playTone(heavy ? 62 : 95, heavy ? 0.65 : 0.28, 'sawtooth', heavy ? 0.22 : 0.14);
  }

  public playThunder(): void {
    this.playNoiseBurst(1.1, 160, 0.16);
  }

  public playVictory(): void {
    this.playTone(440, 0.2, 'triangle', 0.12, 0);
    this.playTone(554, 0.2, 'triangle', 0.12, 0.16);
    this.playTone(659, 0.25, 'triangle', 0.14, 0.32);
    this.playTone(880, 0.45, 'triangle', 0.15, 0.52);
  }

  public playDefeat(): void {
    this.playTone(310, 0.28, 'sawtooth', 0.12, 0);
    this.playTone(233, 0.35, 'sawtooth', 0.12, 0.24);
    this.playTone(165, 0.6, 'sawtooth', 0.14, 0.5);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.musicOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already closed
    }
    this.ctx = null;
  }
}

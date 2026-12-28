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
  private noiseBuffer: AudioBuffer | null = null;
  private lockBeepTimer = 0;
  private warningTimer = 0;
  private volume = 0.72;
  private muted = false;
  private musicEnabled = true;
  private unlocked = false;
  // Adaptive music sequencer state (16th-note steps, 4-bar progression in A minor)
  private musicStep = 0;
  private musicTimer = 0;
  private musicIntensity = 0;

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

      // Shared 2 s white-noise buffer for wind, cannon, explosions and percussion (no per-shot allocation)
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = noiseBuffer;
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

      // Music bus: adaptive synth score is scheduled into this gain node
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.masterGain);

      // Low atmospheric drone under the score
      const musicFilter = this.ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 240;
      const droneGain = this.ctx.createGain();
      droneGain.gain.value = 0.12;
      this.musicOsc = this.ctx.createOscillator();
      this.musicOsc.type = 'sawtooth';
      this.musicOsc.frequency.value = 55; // A1 cobalt pulse
      this.musicOsc.connect(musicFilter);
      musicFilter.connect(droneGain);
      droneGain.connect(this.musicGain);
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
    if (!this.ctx || !this.masterGain) return;
    try {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.04);
    } catch {
      // Ignore closed context
    }
  }

  public updateContinuous(
    active: boolean,
    speedNorm: number,
    afterburner: boolean,
    lockStatus: 'none' | 'acquiring' | 'locked' | 'lost',
    incomingMissile: boolean,
    dt: number,
    combatIntensity = 0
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

    this.musicGain.gain.setTargetAtTime(this.musicEnabled ? 0.55 : 0, now, 0.25);

    // Adaptive score: tempo and layers scale with combat intensity (0 = cruise, 1 = furball)
    if (this.musicEnabled) {
      this.tickMusic(dt, Math.max(0, Math.min(1, combatIntensity)));
    }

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

  // --- Adaptive music sequencer ---------------------------------------------------------------

  private static readonly BARS: Array<{ root: number; triad: number[] }> = [
    { root: 55.0, triad: [220.0, 261.63, 329.63, 440.0] }, // Am
    { root: 43.65, triad: [174.61, 220.0, 261.63, 349.23] }, // F
    { root: 65.41, triad: [261.63, 329.63, 392.0, 523.25] }, // C
    { root: 49.0, triad: [196.0, 246.94, 293.66, 392.0] }, // G
  ];

  private tickMusic(dt: number, intensity: number): void {
    if (!this.ctx || !this.musicGain) return;
    this.musicIntensity += (intensity - this.musicIntensity) * Math.min(1, dt * 1.4);
    const level = this.musicIntensity;
    const bpm = 94 + level * 30; // 94 bpm cruising -> 124 bpm in a furball
    const stepDur = 60 / bpm / 4; // 16th note
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer += stepDur;
    if (this.musicTimer < -stepDur) this.musicTimer = stepDur;
    const s = this.musicStep++ % 64;
    const step = s % 16;
    const bar = SoundEngine.BARS[Math.floor(s / 16) % SoundEngine.BARS.length];
    const bus = this.musicGain;

    // Kick: four on the floor, softer during cruise
    if (step % 4 === 0 && level > 0.04) {
      this.toneTo(bus, 120, 0.16, 'sine', 0.16 + level * 0.12, 0, 42);
    }
    // Snare / clap on the backbeat once the fight is on
    if ((step === 4 || step === 12) && level > 0.3) {
      this.noiseTo(bus, 0.09, 'bandpass', 1900, 0.05 + level * 0.04);
    }
    // Hi-hats: off-beat eighths, sixteenths at high intensity
    if ((step % 2 === 0 || level > 0.65) && step % 4 !== 0 && level > 0.12) {
      this.noiseTo(bus, 0.028, 'highpass', 6800, 0.018 + level * 0.014);
    }
    // Synthwave bass: eighth-note pulse with a fifth pickup
    if (step % 2 === 0) {
      const fifth = step === 6 || step === 14;
      const freq = fifth ? bar.root * 3 : bar.root * 2;
      this.toneTo(bus, freq, stepDur * 1.7, 'sawtooth', 0.075 + level * 0.035, 0, freq * 0.985);
    }
    // Arpeggio: eighths when engaged, sixteenths when it is hot
    if (level > 0.28 && (step % 2 === 0 || level > 0.72)) {
      const idx = (Math.floor(s / (level > 0.72 ? 1 : 2)) + Math.floor(s / 16) * 2) % bar.triad.length;
      const note = bar.triad[idx] * (step >= 8 ? 2 : 1);
      this.toneTo(bus, note, stepDur * 1.35, 'triangle', 0.028 + level * 0.024);
    }
    // Pad: soft sustained chord swell on each bar start
    if (step === 0) {
      const barLen = stepDur * 16;
      this.toneTo(bus, bar.root * 4, barLen * 0.95, 'sawtooth', 0.03, 0, bar.root * 3.98);
      this.toneTo(bus, bar.root * 6, barLen * 0.95, 'sawtooth', 0.02, 0, bar.root * 5.97);
    }
  }

  private toneTo(dest: AudioNode, freq: number, duration: number, type: OscillatorType, gainAmt: number, delay = 0, freqEnd?: number): void {
    if (!this.ctx || this.muted) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainAmt, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    } catch {
      // Ignore scheduling errors on a closing context
    }
  }

  private noiseTo(dest: AudioNode, duration: number, filterType: BiquadFilterType, filterFreq: number, gainAmt: number): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = filterFreq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gainAmt, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      src.connect(filter);
      filter.connect(g);
      g.connect(dest);
      src.start(now, Math.random() * 1.5, duration + 0.03);
    } catch {
      // Ignore scheduling errors on a closing context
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
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainAmt, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    filter.connect(g);
    g.connect(this.masterGain);

    if (this.noiseBuffer) {
      // Reuse the shared noise buffer: no per-shot AudioBuffer allocation
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.connect(filter);
      src.start(now, Math.random() * Math.max(0.01, 2 - duration - 0.05), duration + 0.03);
      return;
    }

    const len = Math.max(128, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(filter);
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

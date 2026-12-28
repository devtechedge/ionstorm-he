import { applyDeadZone, clamp } from './flight';
import type { ControlSettings, InputFrame, WingmanCommand } from './types';

export interface TouchInputOverrides {
  stickX: number; // -1..1
  stickY: number; // -1..1 (up is negative on screen -> converted cleanly)
  throttle: number | null;
  afterburner: boolean;
  fireCannon: boolean;
  fireMissile: boolean;
  fireIon: boolean;
  deployFlare: boolean;
  shieldBurst: boolean;
  cycleTarget: boolean;
  brake: boolean;
}

/**
 * Unified input controller combining keyboard, mouse, Gamepad API, optional calibrated gyroscope,
 * and independent multi-touch virtual flight controls.
 */
export class FlightInputHub {
  private keys = new Set<string>();
  private mouseFire = false;
  private prevPadMissile = false;
  private throttleValue = 0.68;
  // Virtual-stick mouse steering axes (-1..1; x right = roll right, y up = pitch up)
  private mouseAxes = { x: 0, y: 0 };
  // Smoothed keyboard axes so digital keys ramp like a stick instead of snapping to full deflection
  private kbdRoll = 0;
  private kbdPitch = 0;
  private kbdYaw = 0;
  private pendingCycleTarget = false;
  private pendingFlare = false;
  private pendingShield = false;
  private pendingIon = false;
  private pendingMissile = false;
  private pendingWingmanCommand: WingmanCommand | null = null;
  private gyroBeta = 0;
  private gyroGamma = 0;
  private gyroBaseBeta = 0;
  private gyroBaseGamma = 0;
  private gyroListening = false;

  public touch: TouchInputOverrides = {
    stickX: 0,
    stickY: 0,
    throttle: null,
    afterburner: false,
    fireCannon: false,
    fireMissile: false,
    fireIon: false,
    deployFlare: false,
    shieldBurst: false,
    cycleTarget: false,
    brake: false,
  };

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;
  private onVisibilityBound: () => void;
  private onGyroBound: (e: DeviceOrientationEvent) => void;

  public onPauseToggle?: () => void;
  public onCameraCycle?: () => void;
  public onMuteToggle?: () => void;

  constructor() {
    this.onKeyDownBound = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (e.code === 'Escape' || e.code === 'KeyP') this.onPauseToggle?.();
        if (e.code === 'KeyV') this.onCameraCycle?.();
        if (e.code === 'KeyM') this.onMuteToggle?.();
        if (e.code === 'KeyT' || e.code === 'Tab') {
          e.preventDefault();
          this.pendingCycleTarget = true;
        }
        if (e.code === 'KeyF') this.pendingFlare = true;
        if (e.code === 'KeyC') this.pendingShield = true;
        if (e.code === 'KeyQ') this.pendingIon = true;
        if (e.code === 'KeyE') this.pendingMissile = true;
        if (e.code === 'Digit1') this.pendingWingmanCommand = 'attack_target';
        if (e.code === 'Digit2') this.pendingWingmanCommand = 'cover_me';
        if (e.code === 'Digit3') this.pendingWingmanCommand = 'engage_nearest';
        if (e.code === 'Digit4') this.pendingWingmanCommand = 'regroup';
        if (e.code === 'Digit5') this.pendingWingmanCommand = 'defend_objective';
      }
      this.keys.add(e.code);
    };

    this.onKeyUpBound = (e) => {
      this.keys.delete(e.code);
    };

    this.onBlurBound = () => this.clearAll();
    this.onVisibilityBound = () => {
      if (document.hidden) this.clearAll();
    };

    this.onGyroBound = (e) => {
      this.gyroBeta = e.beta ?? 0;
      this.gyroGamma = e.gamma ?? 0;
    };
  }

  public attach(): void {
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
    this.setGyroActive(false);
  }

  public setMouseButtons(fireCannon: boolean, fireMissile: boolean): void {
    this.mouseFire = fireCannon;
    if (fireMissile) this.pendingMissile = true;
  }

  /** Virtual-stick steering: pointer offset from the screen centre, each axis in -1..1. */
  public setMouseAxes(x: number, y: number): void {
    this.mouseAxes.x = clamp(x, -1, 1);
    this.mouseAxes.y = clamp(y, -1, 1);
  }

  public triggerOneShot(action: 'missile' | 'ion' | 'flare' | 'shield' | 'cycle'): void {
    if (action === 'missile') this.pendingMissile = true;
    if (action === 'ion') this.pendingIon = true;
    if (action === 'flare') this.pendingFlare = true;
    if (action === 'shield') this.pendingShield = true;
    if (action === 'cycle') this.pendingCycleTarget = true;
  }

  public triggerWingmanCommand(cmd: WingmanCommand): void {
    this.pendingWingmanCommand = cmd;
  }

  public setBrake(active: boolean): void {
    this.touch.brake = active;
  }

  public async requestGyroPermission(): Promise<boolean> {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return false;
    }
    const doe = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof doe.requestPermission === 'function') {
      try {
        const res = await doe.requestPermission();
        return res === 'granted';
      } catch {
        return false;
      }
    }
    return true;
  }

  public setGyroActive(enabled: boolean): void {
    if (enabled && !this.gyroListening) {
      window.addEventListener('deviceorientation', this.onGyroBound);
      this.gyroListening = true;
    } else if (!enabled && this.gyroListening) {
      window.removeEventListener('deviceorientation', this.onGyroBound);
      this.gyroListening = false;
    }
  }

  public calibrateGyro(): void {
    this.gyroBaseBeta = this.gyroBeta;
    this.gyroBaseGamma = this.gyroGamma;
  }

  public clearAll(): void {
    this.keys.clear();
    this.mouseFire = false;
    this.prevPadMissile = false;
    this.mouseAxes.x = 0;
    this.mouseAxes.y = 0;
    this.kbdRoll = 0;
    this.kbdPitch = 0;
    this.kbdYaw = 0;
    this.pendingCycleTarget = false;
    this.pendingFlare = false;
    this.pendingShield = false;
    this.pendingIon = false;
    this.pendingMissile = false;
    this.pendingWingmanCommand = null;
    this.touch.stickX = 0;
    this.touch.stickY = 0;
    this.touch.fireCannon = false;
    this.touch.fireMissile = false;
    this.touch.fireIon = false;
    this.touch.deployFlare = false;
    this.touch.shieldBurst = false;
    this.touch.cycleTarget = false;
    this.touch.afterburner = false;
    this.touch.brake = false;
  }

  public sample(settings: ControlSettings, dt: number): InputFrame {
    this.setGyroActive(settings.gyroEnabled);

    // Keyboard axes: target deflection from held keys, then a short attack ramp (about 0.2 s
    // time constant) and a quicker release so a tap gives a small, controllable correction.
    let keyRoll = 0;
    let keyPitch = 0;
    let keyYaw = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) keyRoll -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) keyRoll += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) keyPitch += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) keyPitch -= 1;
    if (this.keys.has('KeyZ')) keyYaw -= 1;
    if (this.keys.has('KeyX')) keyYaw += 1;

    const rampRoll = 1 - Math.exp(-Math.max(dt, 0.001) / (keyRoll === 0 ? 0.08 : 0.2));
    const rampPitch = 1 - Math.exp(-Math.max(dt, 0.001) / (keyPitch === 0 ? 0.08 : 0.2));
    const rampYaw = 1 - Math.exp(-Math.max(dt, 0.001) / (keyYaw === 0 ? 0.08 : 0.2));
    this.kbdRoll += (keyRoll - this.kbdRoll) * rampRoll;
    this.kbdPitch += (keyPitch - this.kbdPitch) * rampPitch;
    this.kbdYaw += (keyYaw - this.kbdYaw) * rampYaw;

    let roll = this.kbdRoll;
    let pitch = this.kbdPitch;
    let yaw = this.kbdYaw;

    // Mouse virtual stick: pointer position relative to the screen centre steers the jet
    if (settings.mouseSteer) {
      roll += applyDeadZone(this.mouseAxes.x, settings.deadZone);
      pitch += applyDeadZone(this.mouseAxes.y, settings.deadZone);
    }

    // Keyboard throttle adjustment
    if (this.keys.has('Equal') || this.keys.has('NumpadAdd') || this.keys.has('KeyR')) {
      this.throttleValue = clamp(this.throttleValue + 0.55 * dt, 0.1, 1.2);
    }
    if (this.keys.has('Minus') || this.keys.has('NumpadSubtract')) {
      this.throttleValue = clamp(this.throttleValue - 0.55 * dt, 0.1, 1.2);
    }

    // Touch virtual stick overrides if moved
    if (Math.abs(this.touch.stickX) > 0.001 || Math.abs(this.touch.stickY) > 0.001) {
      roll += applyDeadZone(this.touch.stickX, settings.deadZone);
      pitch += applyDeadZone(-this.touch.stickY, settings.deadZone);
    }

    // Optional calibrated gyroscope (additive tilt)
    if (settings.gyroEnabled && this.gyroListening) {
      const dg = clamp((this.gyroGamma - this.gyroBaseGamma) / 28, -1, 1) * settings.gyroSensitivity;
      const db = clamp((this.gyroBeta - this.gyroBaseBeta) / 24, -1, 1) * settings.gyroSensitivity;
      roll += applyDeadZone(dg, 0.08);
      pitch += applyDeadZone(db, 0.08);
    }

    // Gamepad API support
    const gamepads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = gamepads && gamepads[0];
    if (pad) {
      const gx = applyDeadZone(pad.axes[0] ?? 0, settings.deadZone);
      const gy = applyDeadZone(-(pad.axes[1] ?? 0), settings.deadZone);
      roll += gx;
      pitch += gy;
      if (pad.axes.length > 2) {
        yaw += applyDeadZone(pad.axes[2] ?? 0, settings.deadZone);
      }
      if (pad.buttons[7]?.pressed) this.throttleValue = Math.min(1.2, this.throttleValue + 0.6 * dt);
      if (pad.buttons[6]?.pressed) this.throttleValue = Math.max(0.1, this.throttleValue - 0.6 * dt);
    }

    if (settings.invertPitch) pitch = -pitch;
    roll = clamp(roll * settings.sensitivity, -1, 1);
    pitch = clamp(pitch * settings.sensitivity, -1, 1);
    yaw = clamp(yaw, -1, 1);

    const throttle = this.touch.throttle !== null ? this.touch.throttle : this.throttleValue;
    const afterburner =
      this.touch.afterburner ||
      throttle > 1.01 ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight');

    const padFire = Boolean(pad?.buttons[0]?.pressed);
    const padMissile = Boolean(pad?.buttons[1]?.pressed);
    const padMissileDown = padMissile && !this.prevPadMissile;
    const padFlare = Boolean(pad?.buttons[2]?.pressed);
    const padIon = Boolean(pad?.buttons[3]?.pressed);
    this.prevPadMissile = padMissile;

    const frame: InputFrame = {
      roll,
      pitch,
      yaw,
      throttle,
      afterburner,
      fireCannon: this.keys.has('Space') || this.mouseFire || this.touch.fireCannon || padFire,
      fireMissile: this.pendingMissile || this.touch.fireMissile || padMissileDown,
      fireIon: this.pendingIon || this.touch.fireIon || padIon,
      deployFlare: this.pendingFlare || this.touch.deployFlare || padFlare,
      shieldBurst: this.pendingShield || this.touch.shieldBurst,
      cycleTarget: this.pendingCycleTarget || this.touch.cycleTarget,
      brake: this.keys.has('ControlLeft') || this.keys.has('KeyB') || this.touch.brake,
      wingmanCommand: this.pendingWingmanCommand,
    };

    // Consume single-frame edge actions
    this.pendingCycleTarget = false;
    this.pendingFlare = false;
    this.pendingShield = false;
    this.pendingIon = false;
    this.pendingMissile = false;
    this.pendingWingmanCommand = null;
    this.touch.cycleTarget = false;
    this.touch.deployFlare = false;
    this.touch.shieldBurst = false;
    this.touch.fireMissile = false;
    this.touch.fireIon = false;

    return frame;
  }
}

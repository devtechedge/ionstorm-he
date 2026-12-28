import test from 'node:test';
import assert from 'node:assert/strict';
import { FlightInputHub } from './input';
import { createDefaultProfile } from './profile';

const settings = createDefaultProfile().settings;

test('mouse cannon fire is level-triggered while mouse missiles are edge-triggered', () => {
  const hub = new FlightInputHub();

  hub.setMouseButtons(true, true);
  const first = hub.sample(settings, 1 / 60);
  assert.equal(first.fireCannon, true, 'Holding the left button should keep the cannon firing');
  assert.equal(first.fireMissile, true, 'Right-click should launch a missile on the press frame');

  const second = hub.sample(settings, 1 / 60);
  assert.equal(second.fireCannon, true, 'Cannon stays on while the button is held');
  assert.equal(second.fireMissile, false, 'Held missile button must not auto-launch every frame');

  // A fresh press (right click again) is a new edge
  hub.setMouseButtons(false, true);
  assert.equal(hub.sample(settings, 1 / 60).fireMissile, true);

  hub.setMouseButtons(false, false);
  const released = hub.sample(settings, 1 / 60);
  assert.equal(released.fireCannon, false);
  assert.equal(released.fireMissile, false);
});

test('clearAll releases held mouse fire and one-shot buffers', () => {
  const hub = new FlightInputHub();
  hub.setMouseButtons(true, true);
  hub.triggerOneShot('flare');
  hub.clearAll();
  const frame = hub.sample(settings, 1 / 60);
  assert.equal(frame.fireCannon, false);
  assert.equal(frame.fireMissile, false);
  assert.equal(frame.deployFlare, false);
});

test('gamepad missile button is edge-triggered on press', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  const pad = { axes: [0, 0, 0, 0], buttons, connected: true };
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
  try {
    const hub = new FlightInputHub();
    buttons[1].pressed = true;
    assert.equal(hub.sample(settings, 1 / 60).fireMissile, true, 'First frame of pad press launches');
    assert.equal(hub.sample(settings, 1 / 60).fireMissile, false, 'Holding the pad button must not relaunch');
    buttons[1].pressed = false;
    hub.sample(settings, 1 / 60);
    buttons[1].pressed = true;
    assert.equal(hub.sample(settings, 1 / 60).fireMissile, true, 'Releasing and pressing again fires again');
  } finally {
    if (original) Object.defineProperty(navigator, 'getGamepads', original);
    else delete (navigator as unknown as Record<string, unknown>).getGamepads;
  }
});

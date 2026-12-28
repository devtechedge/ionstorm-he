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

test('keyboard axes ramp toward deflection and mouse steering adds a virtual stick', () => {
  const noMouse = { ...createDefaultProfile().settings, mouseSteer: false };
  const hub = new FlightInputHub();
  const keys = (hub as unknown as { keys: Set<string> }).keys;
  keys.add('KeyD');
  const first = hub.sample(noMouse, 1 / 60);
  assert.ok(first.roll > 0 && first.roll < 0.25, `first frame should be a small fraction of full roll, got ${first.roll}`);
  for (let i = 0; i < 60; i++) hub.sample(noMouse, 1 / 60);
  const held = hub.sample(noMouse, 1 / 60);
  assert.ok(held.roll > 0.9, `holding the key should approach full deflection, got ${held.roll}`);
  keys.clear();
  for (let i = 0; i < 30; i++) hub.sample(noMouse, 1 / 60);
  assert.ok(Math.abs(hub.sample(noMouse, 1 / 60).roll) < 0.05, 'releasing the key should quickly recentre');

  const mouseHub = new FlightInputHub();
  const withMouse = createDefaultProfile().settings;
  assert.equal(withMouse.mouseSteer, true, 'mouse steering is on by default');
  mouseHub.setMouseAxes(0.8, -0.4);
  const frame = mouseHub.sample(withMouse, 1 / 60);
  assert.ok(frame.roll > 0.5, `pointer right of centre should roll right, got ${frame.roll}`);
  assert.ok(frame.pitch < -0.2, `pointer below centre pushes the nose down, got ${frame.pitch}`);
  mouseHub.setMouseAxes(0, 0);
  const centred = mouseHub.sample(withMouse, 1 / 60);
  assert.equal(centred.roll, 0);
  assert.equal(centred.pitch, 0);

  // With mouse steering disabled the axes are ignored
  const offHub = new FlightInputHub();
  offHub.setMouseAxes(0.9, 0.9);
  const offFrame = offHub.sample(noMouse, 1 / 60);
  assert.equal(offFrame.roll, 0);
  assert.equal(offFrame.pitch, 0);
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

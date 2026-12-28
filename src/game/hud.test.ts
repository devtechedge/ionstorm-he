import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScreenAnchor, EDGE_MARGIN_X, EDGE_MARGIN_Y } from './hud';

test('on-screen contacts keep their projected coordinates', () => {
  const a = computeScreenAnchor({ x: 0.42, y: 0.61, inFront: true }, null);
  assert.equal(a.offscreen, false);
  assert.equal(a.x, 0.42);
  assert.equal(a.y, 0.61);
});

test('contacts beyond the frame clamp to the matching edge with an outward angle', () => {
  const right = computeScreenAnchor({ x: 1.4, y: 0.5, inFront: true }, null);
  assert.equal(right.offscreen, true);
  assert.ok(Math.abs(right.x - (1 - EDGE_MARGIN_X)) < 1e-6);
  assert.ok(Math.abs(right.y - 0.5) < 1e-6);
  assert.ok(Math.abs(right.edgeAngleDeg) < 1e-6);

  const top = computeScreenAnchor({ x: 0.5, y: -0.6, inFront: true }, null);
  assert.equal(top.offscreen, true);
  assert.ok(Math.abs(top.y - EDGE_MARGIN_Y) < 1e-6);
  assert.ok(Math.abs(top.edgeAngleDeg + 90) < 1e-6);
});

test('behind-camera contacts use the camera-space direction for the edge arrow', () => {
  const right = computeScreenAnchor({ x: 0.2, y: 0.3, inFront: false }, { x: 1, y: 0, z: 1 });
  assert.equal(right.offscreen, true);
  assert.ok(Math.abs(right.x - (1 - EDGE_MARGIN_X)) < 1e-6);
  assert.ok(Math.abs(right.y - 0.5) < 1e-6);
  assert.ok(Math.abs(right.edgeAngleDeg) < 1e-6);

  const above = computeScreenAnchor({ x: 0.2, y: 0.3, inFront: false }, { x: 0, y: 1, z: 1 });
  assert.ok(Math.abs(above.y - EDGE_MARGIN_Y) < 1e-6);
  assert.ok(Math.abs(above.edgeAngleDeg + 90) < 1e-6);

  // Directly behind the camera falls back to the bottom edge
  const abeam = computeScreenAnchor({ x: 0.2, y: 0.3, inFront: false }, { x: 0, y: 0, z: 1 });
  assert.ok(Math.abs(abeam.y - (1 - EDGE_MARGIN_Y)) < 1e-6);
  assert.ok(Math.abs(abeam.edgeAngleDeg - 90) < 1e-6);
});

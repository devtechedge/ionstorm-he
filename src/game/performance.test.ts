import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGpu, ResolutionScaler } from './performance';

test('GPU classification separates software, low, mid and high renderers', () => {
  assert.equal(classifyGpu('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))'), 'software');
  assert.equal(classifyGpu('Mesa llvmpipe (LLVM 15.0.7, 256 bits)'), 'software');
  assert.equal(classifyGpu('Intel(R) UHD Graphics 620'), 'low');
  assert.equal(classifyGpu('Adreno 618'), 'low');
  assert.equal(classifyGpu('NVIDIA GeForce RTX 4070 Laptop GPU'), 'high');
  assert.equal(classifyGpu('Apple M2 Pro'), 'high');
  assert.equal(classifyGpu('AMD Radeon RX 7800 XT'), 'high');
  assert.equal(classifyGpu('Some Unknown Integrated GPU'), 'mid');
});

test('GPU classification uses texture-size and memory hints for unknown renderers', () => {
  assert.equal(classifyGpu('Generic GPU', { maxTextureSize: 4096 }), 'low');
  assert.equal(classifyGpu('Generic GPU', { mobile: true, deviceMemoryGb: 3 }), 'low');
  assert.equal(classifyGpu('Generic GPU', { maxTextureSize: 16384, mobile: true, deviceMemoryGb: 6 }), 'mid');
});

test('resolution scaler steps down on sustained slow frames after warmup', () => {
  const scaler = new ResolutionScaler({ enabled: true, warmupSec: 0.5, cooldownSec: 0.5, targetMs: 17 });
  let changed = false;
  for (let i = 0; i < 60; i++) {
    if (scaler.update(40)) changed = true;
  }
  assert.equal(changed, true);
  assert.ok(scaler.getScale() < 1, `expected scale < 1, got ${scaler.getScale()}`);
  assert.ok(scaler.getFps() < 40, `expected fps < 40, got ${scaler.getFps()}`);
});

test('resolution scaler recovers when frame times return below the target', () => {
  const scaler = new ResolutionScaler({
    enabled: true,
    warmupSec: 0.2,
    cooldownSec: 0.4,
    targetMs: 17,
    minScale: 0.6,
  });
  for (let i = 0; i < 120; i++) scaler.update(45);
  const dipped = scaler.getScale();
  assert.ok(dipped < 1);
  let recovered = false;
  for (let i = 0; i < 180; i++) {
    if (scaler.update(11)) recovered = true;
  }
  assert.equal(recovered, true);
  assert.ok(scaler.getScale() > dipped);
  assert.ok(scaler.getScale() <= 1);
});

test('resolution scaler reports no FPS until a real frame is measured', () => {
  const scaler = new ResolutionScaler({ enabled: true, warmupSec: 0 });
  assert.equal(scaler.getFps(), 0);
  assert.equal(scaler.getFrameMs(), 0);
  scaler.update(50);
  assert.equal(scaler.getFps(), 20);
  assert.equal(scaler.getFrameMs(), 50);
  scaler.reset();
  assert.equal(scaler.getFps(), 0);
});

test('resolution scaler holds steady inside the hysteresis band and respects disabled state', () => {
  const scaler = new ResolutionScaler({ enabled: true, warmupSec: 0, cooldownSec: 0.2, targetMs: 17 });
  for (let i = 0; i < 100; i++) assert.equal(scaler.update(17), false);
  assert.equal(scaler.getScale(), 1);

  scaler.configure({ enabled: false });
  for (let i = 0; i < 100; i++) assert.equal(scaler.update(80), false);
  assert.equal(scaler.getScale(), 1);
});

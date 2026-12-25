import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampFov,
  clampPitch,
  computeDownsampledSize,
  createEquirect360Viewer,
  FRAG_SHADER,
  rayToEquirectUv,
  screenPointToEquirectUv,
  VERT_SHADER,
  wrapYaw,
} from '../src/index.js';

test('forward horizon ray (0, 0, -1) maps to equirectangular center (u=0.5, v=0.5)', () => {
  const hit = rayToEquirectUv(0, 0, -1);
  assert.ok(Math.abs(hit.u - 0.5) < 1e-9);
  assert.ok(Math.abs(hit.v - 0.5) < 1e-9);
  assert.ok(Math.abs(hit.lon) < 1e-9);
  assert.ok(Math.abs(hit.lat) < 1e-9);
});

test('zenith (+Y) and nadir (-Y) map cleanly to v=0 and v=1 poles', () => {
  const zenith = rayToEquirectUv(0, 1, 0);
  const nadir = rayToEquirectUv(0, -1, 0);
  assert.ok(Math.abs(zenith.v - 0) < 1e-9);
  assert.ok(Math.abs(nadir.v - 1) < 1e-9);
});

test('left (-X) and right (+X) 90-degree rays map to u=0.25 and u=0.75', () => {
  const left = rayToEquirectUv(-1, 0, 0);
  const right = rayToEquirectUv(1, 0, 0);
  assert.ok(Math.abs(left.u - 0.25) < 1e-9);
  assert.ok(Math.abs(right.u - 0.75) < 1e-9);
  assert.ok(Math.abs(left.v - 0.5) < 1e-9);
});

test('rear seam (+Z) wraps continuously across u near 0 / 1 without NaN', () => {
  const eps = 1e-5;
  const rearRight = rayToEquirectUv(eps, 0, 1);
  const rearLeft = rayToEquirectUv(-eps, 0, 1);
  assert.ok(rearRight.u > 0.999, `expected rearRight.u > 0.999, got ${rearRight.u}`);
  assert.ok(rearLeft.u < 0.001, `expected rearLeft.u < 0.001, got ${rearLeft.u}`);
});

test('screenPointToEquirectUv picks exact center UV at ndc=(0,0) for arbitrary yaw and pitch', () => {
  const hit = screenPointToEquirectUv({
    ndcX: 0,
    ndcY: 0,
    yaw: Math.PI / 2, // looking due left (-X) or rotated by +90 deg
    pitch: 0,
    fovDeg: 88,
    aspect: 16 / 9,
  });
  // At yaw = +PI/2 with our right-handed camera rotation (x' = z*sy = -1), camera looks toward -X (u = 0.25)
  assert.ok(Math.abs(hit.u - 0.25) < 1e-9, `expected u=0.25, got ${hit.u}`);
  assert.ok(Math.abs(hit.v - 0.5) < 1e-9);
});

test('computeDownsampledSize preserves 2:1 aspect ratio when 8K texture exceeds mobile GPU cap', () => {
  const keep4k = computeDownsampledSize(4096, 2048, 4096);
  assert.deepEqual(keep4k, { width: 4096, height: 2048, scaled: false });

  const down8k = computeDownsampledSize(8192, 4096, 4096);
  assert.deepEqual(down8k, { width: 4096, height: 2048, scaled: true });

  const downMobile = computeDownsampledSize(8192, 4096, 2048);
  assert.deepEqual(downMobile, { width: 2048, height: 1024, scaled: true });
});

test('camera clamping and yaw wrapping remain bounded', () => {
  assert.equal(clampFov(12), 42);
  assert.equal(clampFov(160), 108);
  assert.equal(clampPitch(3.0, 1.35), 1.35);
  assert.equal(clampPitch(-3.0, 1.35), -1.35);
  const wrapped = wrapYaw(Math.PI * 3);
  assert.ok(wrapped >= -Math.PI && wrapped <= Math.PI);
});

test('GLSL shaders expose expected uniforms and attributes', () => {
  assert.match(VERT_SHADER, /attribute\s+vec2\s+aPos/);
  for (const uniform of ['uTex', 'uYaw', 'uPitch', 'uFov', 'uAspect']) {
    assert.match(FRAG_SHADER, new RegExp(`uniform\\s+\\w+\\s+${uniform}`));
  }
});

test('createEquirect360Viewer throws a clear error outside browser DOM', () => {
  assert.throws(() => createEquirect360Viewer(null), /browser DOM environment/);
});

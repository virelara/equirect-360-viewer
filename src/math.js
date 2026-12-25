/**
 * Pure spherical & camera projection math for 2:1 equirectangular panoramas.
 */

const PI = Math.PI;
const TWO_PI = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;

export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function clampPitch(rad, maxAbs = 1.35) {
  const limit = Math.max(0.1, Math.min(PI * 0.495, Math.abs(maxAbs)));
  return clamp(rad, -limit, limit);
}

export function clampFov(deg, min = 42, max = 108) {
  return clamp(deg, min, max);
}

export function wrapYaw(rad) {
  if (!Number.isFinite(rad)) return 0;
  let y = ((rad + PI) % TWO_PI + TWO_PI) % TWO_PI - PI;
  if (Object.is(y, -0)) y = 0;
  return y;
}

function fract(x) {
  return x - Math.floor(x);
}

/**
 * Projects a 3D direction vector (right=+X, up=+Y, forward=-Z) onto 2:1 equirectangular UV [0..1].
 * Matches the GLSL fragment ray-caster 1:1.
 */
export function rayToEquirectUv(dx, dy, dz) {
  const len = Math.hypot(dx, dy, dz) || 1;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;

  const lon = Math.atan2(nx, -nz);
  const lat = Math.asin(clamp(ny, -1, 1));
  const u = fract(lon / TWO_PI + 0.5);
  const v = clamp(0.5 - lat / PI, 0, 1);

  return { u, v, lon, lat };
}

/**
 * Converts normalized device coordinates (ndcX, ndcY in [-1, 1]) + camera pose
 * into exact (u, v, lon, lat) coordinates on the 2:1 equirectangular panorama.
 * Useful for placing or hit-testing 360° virtual-tour hotspots without Three.js Raycaster.
 */
export function screenPointToEquirectUv({
  ndcX = 0,
  ndcY = 0,
  yaw = 0,
  pitch = 0,
  fovDeg = 88,
  aspect = 16 / 9,
} = {}) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const tanHalf = Math.tan(clampFov(fovDeg, 10, 150) * DEG_TO_RAD * 0.5);

  let x = ndcX * safeAspect * tanHalf;
  let y = ndcY * tanHalf;
  let z = -1;

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const py = y * cp - z * sp;
  const pz = y * sp + z * cp;
  y = py;
  z = pz;

  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const yx = x * cy + z * sy;
  const yz = -x * sy + z * cy;
  x = yx;
  z = yz;

  return rayToEquirectUv(x, y, z);
}

/**
 * Computes GPU-safe upload dimensions when an 8K (8192×4096) panorama exceeds a mobile
 * device's MAX_TEXTURE_SIZE limit.
 */
export function computeDownsampledSize(width, height, maxTextureSize = 4096) {
  const w = Math.max(2, Math.floor(width || 2));
  const h = Math.max(1, Math.floor(height || 1));
  const cap = Math.max(64, Math.floor(maxTextureSize || 4096));
  if (w <= cap && h <= cap) {
    return { width: w, height: h, scaled: false };
  }
  const scale = cap / Math.max(w, h);
  return {
    width: Math.max(2, Math.floor(w * scale)),
    height: Math.max(1, Math.floor(h * scale)),
    scaled: true,
  };
}

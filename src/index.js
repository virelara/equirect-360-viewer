import {
  clamp,
  clampFov,
  clampPitch,
  computeDownsampledSize,
  rayToEquirectUv,
  screenPointToEquirectUv,
  wrapYaw,
} from './math.js';
import { FRAG_SHADER, VERT_SHADER } from './shaders.js';

export {
  clamp,
  clampFov,
  clampPitch,
  computeDownsampledSize,
  FRAG_SHADER,
  rayToEquirectUv,
  screenPointToEquirectUv,
  VERT_SHADER,
  wrapYaw,
};

function compileShader(gl, type, source) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function isSameOriginOrRelative(url) {
  if (!url) return true;
  if (url.startsWith('/') || url.startsWith('data:') || url.startsWith('blob:')) return true;
  try {
    if (typeof location !== 'undefined' && location.origin) {
      return new URL(url, location.origin).origin === location.origin;
    }
  } catch {}
  return false;
}

/**
 * Mounts a zero-dependency WebGL2/WebGL1 360° equirectangular sphere viewer into a container
 * element or directly onto an existing <canvas>.
 */
export function createEquirect360Viewer(target, options = {}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error('createEquirect360Viewer requires a browser DOM environment.');
  }
  if (!target) {
    throw new Error('Target container or HTMLCanvasElement is required.');
  }

  const ownsCanvas = !(typeof HTMLCanvasElement !== 'undefined' && target instanceof HTMLCanvasElement);
  const canvas = ownsCanvas ? document.createElement('canvas') : target;
  if (ownsCanvas) {
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = options.lockTouchPitchForScroll ? 'pan-y' : 'none';
    canvas.style.cursor = 'grab';
    target.appendChild(canvas);
  }

  const minFov = options.minFov ?? 42;
  const maxFov = options.maxFov ?? 108;
  const maxPitch = options.maxPitch ?? 1.35;
  const maxDpr = options.maxDpr ?? 2.75;
  const maxTexCap = options.maxTextureSize ?? 4096;
  const upgradeDelayMs = options.previewUpgradeDelayMs ?? 240;

  const state = {
    yaw: options.initialYaw ?? 0,
    pitch: clampPitch(options.initialPitch ?? -0.05, maxPitch),
    fov: clampFov(options.initialFov ?? 88, minFov, maxFov),
    autoSpin: options.autoSpin ?? true,
    autoSpinSpeed: options.autoSpinSpeed ?? 0.02,
    disposed: false,
    texReady: false,
    stage: 'idle',
  };

  const gl =
    canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: false }) ||
    canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: false }) ||
    canvas.getContext('experimental-webgl');

  if (!gl) {
    options.onError?.(new Error('WebGL is not supported in this browser.'));
    throw new Error('WebGL context unavailable.');
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER);
  const program = gl.createProgram();
  if (!vs || !fs || !program) {
    throw new Error('Failed to compile equirectangular WebGL shaders.');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('Failed to link equirectangular WebGL program.');
  }
  gl.useProgram(program);

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uTex = gl.getUniformLocation(program, 'uTex');
  const uYaw = gl.getUniformLocation(program, 'uYaw');
  const uPitch = gl.getUniformLocation(program, 'uPitch');
  const uFov = gl.getUniformLocation(program, 'uFov');
  const uAspect = gl.getUniformLocation(program, 'uAspect');

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([12, 12, 14, 255]),
  );

  const anisoExt =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const maxAniso = anisoExt
    ? Math.min(8, Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1)
    : 1;
  const isWebGL2 =
    typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const isPow2 = (v) => (v & (v - 1)) === 0 && v > 0;

  function uploadToGpu(img) {
    const gpuLimit = Math.min(maxTexCap, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048);
    const targetDim = computeDownsampledSize(img.naturalWidth, img.naturalHeight, gpuLimit);
    let source = img;
    if (targetDim.scaled) {
      const off = document.createElement('canvas');
      off.width = targetDim.width;
      off.height = targetDim.height;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, off.width, off.height);
        source = off;
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    const canMipmap = isWebGL2 || (isPow2(targetDim.width) && isPow2(targetDim.height));
    if (canMipmap && anisoExt && maxAniso >= 2) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    gl.uniform1i(uTex, 0);
  }

  let loadToken = 0;
  let hdTimer = 0;

  function setImage({ imageUrl, previewUrl } = {}) {
    if (state.disposed || !imageUrl) return;
    loadToken += 1;
    const token = loadToken;
    window.clearTimeout(hdTimer);
    let hdLoaded = false;
    let hdStarted = false;

    const loadMaster = () => {
      if (state.disposed || token !== loadToken || hdStarted) return;
      hdStarted = true;
      const hdImg = new Image();
      if (!isSameOriginOrRelative(imageUrl)) hdImg.crossOrigin = options.crossOrigin ?? 'anonymous';
      hdImg.decoding = 'async';
      hdImg.onload = () => {
        if (state.disposed || token !== loadToken) return;
        try {
          uploadToGpu(hdImg);
          hdLoaded = true;
          state.texReady = true;
          state.stage = 'hd';
          options.onTextureLoad?.({ stage: 'hd', width: hdImg.naturalWidth, height: hdImg.naturalHeight });
        } catch (err) {
          options.onError?.(err);
        }
      };
      hdImg.onerror = () => {
        if (!state.disposed && token === loadToken && !state.texReady) {
          options.onError?.(new Error(`Failed to load panorama texture: ${imageUrl}`));
        }
      };
      hdImg.src = imageUrl;
    };

    if (previewUrl && previewUrl !== imageUrl) {
      const preImg = new Image();
      if (!isSameOriginOrRelative(previewUrl)) preImg.crossOrigin = options.crossOrigin ?? 'anonymous';
      preImg.decoding = 'async';
      preImg.onload = () => {
        if (state.disposed || token !== loadToken) return;
        if (!hdLoaded) {
          try {
            uploadToGpu(preImg);
            state.texReady = true;
            state.stage = 'preview';
            options.onTextureLoad?.({
              stage: 'preview',
              width: preImg.naturalWidth,
              height: preImg.naturalHeight,
            });
          } catch {}
        }
        hdTimer = window.setTimeout(loadMaster, upgradeDelayMs);
      };
      preImg.onerror = loadMaster;
      preImg.src = previewUrl;
    } else {
      loadMaster();
    }
  }

  if (options.imageUrl) {
    setImage({ imageUrl: options.imageUrl, previewUrl: options.previewUrl });
  }

  const pointers = new Map();
  let drag = { active: false, x: 0, y: 0 };
  let pinchDist = null;
  let interacted = false;

  function notifyInteract() {
    if (!interacted) {
      interacted = true;
      options.onInteract?.();
    }
  }

  const onPointerDown = (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    notifyInteract();
    if (ownsCanvas) canvas.style.cursor = 'grabbing';

    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      drag.active = false;
    } else if (pointers.size === 1) {
      drag = { active: true, x: e.clientX, y: e.clientY };
    }
  };

  const onPointerMove = (e) => {
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDist && dist > 8) {
        state.fov = clampFov(state.fov * (pinchDist / dist), minFov, maxFov);
      }
      pinchDist = dist;
      return;
    }
    if (!drag.active) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    const sens = (state.fov / 72) * 0.0052;
    state.yaw = wrapYaw(state.yaw - dx * sens);
    if (!(options.lockTouchPitchForScroll && e.pointerType === 'touch')) {
      state.pitch = clampPitch(state.pitch + dy * sens, maxPitch);
    }
  };

  const onPointerUp = (e) => {
    pointers.delete(e.pointerId);
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {}
    if (pointers.size < 2) pinchDist = null;
    if (pointers.size === 1) {
      const rem = Array.from(pointers.values())[0];
      drag = { active: true, x: rem.x, y: rem.y };
    } else if (pointers.size === 0) {
      drag.active = false;
      if (ownsCanvas) canvas.style.cursor = 'grab';
    }
  };

  const onWheel = (e) => {
    if (options.enableWheelZoom === false) return;
    e.preventDefault();
    notifyInteract();
    state.fov = clampFov(state.fov + e.deltaY * 0.04, minFov, maxFov);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  let rafId = 0;
  let lastTs = performance.now();

  function renderFrame(ts) {
    if (state.disposed) return;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    if (state.autoSpin && !drag.active && pointers.size === 0 && state.texReady) {
      state.yaw = wrapYaw(state.yaw - dt * state.autoSpinSpeed);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const rect = canvas.getBoundingClientRect();
    const targetW = Math.max(2, Math.floor(rect.width * dpr));
    const targetH = Math.max(2, Math.floor(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(uYaw, state.yaw);
    gl.uniform1f(uPitch, state.pitch);
    gl.uniform1f(uFov, state.fov);
    gl.uniform1f(uAspect, targetW / Math.max(1, targetH));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    rafId = window.requestAnimationFrame(renderFrame);
  }

  rafId = window.requestAnimationFrame(renderFrame);

  return {
    canvas,
    setImage,
    getCamera() {
      return { yaw: state.yaw, pitch: state.pitch, fov: state.fov };
    },
    setCamera(next = {}) {
      if (typeof next.yaw === 'number') state.yaw = wrapYaw(next.yaw);
      if (typeof next.pitch === 'number') state.pitch = clampPitch(next.pitch, maxPitch);
      if (typeof next.fov === 'number') state.fov = clampFov(next.fov, minFov, maxFov);
    },
    setAutoSpin(enabled) {
      state.autoSpin = Boolean(enabled);
    },
    pickUv(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
      return screenPointToEquirectUv({
        ndcX,
        ndcY,
        yaw: state.yaw,
        pitch: state.pitch,
        fovDeg: state.fov,
        aspect: rect.width / Math.max(1, rect.height),
      });
    },
    destroy() {
      if (state.disposed) return;
      state.disposed = true;
      window.clearTimeout(hdTimer);
      window.cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      gl.deleteTexture(texture);
      gl.deleteBuffer(posBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (ownsCanvas && canvas.parentNode === target) {
        target.removeChild(canvas);
      }
    },
  };
}

# equirect-360-viewer

Zero-dependency (**< 5 KB** minified, **0** runtime dependencies) WebGL2 / WebGL1 **360° equirectangular panorama & skybox viewer** for modern web apps, virtual tours, and 3D asset previews.

Most browser 360° viewers pull in a full `600+ KB` Three.js bundle just to texture-map a single sphere. `equirect-360-viewer` uses a direct fragment ray-casting shader on a 4-vertex quad — delivering instant startup, **2-stage progressive `2K → 4K/8K` texture hot-swapping**, hardware **anisotropic mipmap filtering**, mobile **two-finger pinch-to-zoom**, and built-in **screen-to-equirectangular `(u, v)` hotspot picking**.

> **Live Demo & 8K Panorama Generator:** See this exact rendering engine running in production (and generate custom seamless 2K, 4K & 8K `2:1` equirectangular panoramas or skyboxes from text or 1–4 photos) at **[Virelara AI 360° Panorama Generator](https://virelara.com/ai-360-panorama-generator)** · **[Iris360 Pro Online Studio](https://virelara.com/iris360-pro)** · **[8K Skybox Generator](https://virelara.com/skybox-ai-alternative)**.

---

## Features

- **Zero dependencies (`< 5 KB`)** — pure ESM + full TypeScript `.d.ts` definitions, works in Vanilla JS, Astro, React, Vue, Svelte, or Next.js without Three.js bloat.
- **2-Stage Progressive `2K → 8K` Streaming** — paint an instant `~200 KB` 2K WebP preview on frame 1 (`previewUrl`), then silently hot-swap the `4096×2048` or `8192×4096` master (`imageUrl`) onto the GPU with zero white flash or camera jump.
- **Retina Sharpness & Mobile GPU Safety** — enables up to `8×` hardware `EXT_texture_filter_anisotropic` mipmaps on WebGL2 and automatically downsamples 8K textures that exceed a mobile browser's `MAX_TEXTURE_SIZE`.
- **Mobile-Friendly Touch Controls** — pointer inertia drag, two-finger pinch-to-zoom, mouse wheel FOV zoom, and optional `lockTouchPitchForScroll` so full-bleed hero banners don't trap vertical page scrolling on iOS/Android.
- **Math-Only Hotspot Picking (`pickUv`)** — convert any pointer click `(clientX, clientY)` directly into `(u, v, lon, lat)` coordinates on the `2:1` equirectangular map (`screenPointToEquirectUv` also runs headless in Node.js).

---

## Install

```bash
npm install equirect-360-viewer
```

---

## Quick Start

```js
import { createEquirect360Viewer } from 'equirect-360-viewer';

const container = document.getElementById('pano-stage');

const viewer = createEquirect360Viewer(container, {
  previewUrl: '/panoramas/nordic-living-2k.webp', // optional fast Stage-1 preview
  imageUrl: '/panoramas/nordic-living-4k.webp',   // Stage-2 4K or 8K 2:1 equirectangular map
  initialYaw: -0.68,
  initialPitch: -0.07,
  initialFov: 88,
  autoSpin: true,
  lockTouchPitchForScroll: false,
  onTextureLoad({ stage, width, height }) {
    console.log(`Loaded ${stage} texture (${width}x${height})`);
  },
});

// Read or update camera pose programmatically
viewer.setCamera({ yaw: 0, pitch: 0, fov: 75 });

// Convert a click into exact (u, v) coordinates on the 2:1 panorama
viewer.canvas.addEventListener('click', (e) => {
  const { u, v, lon, lat } = viewer.pickUv(e.clientX, e.clientY);
  console.log('Clicked panorama UV:', u.toFixed(4), v.toFixed(4), { lon, lat });
});

// Free WebGL textures, buffers & listeners on unmount
// viewer.destroy();
```

---

## React / Astro Island Example

```tsx
import { useEffect, useRef } from 'react';
import { createEquirect360Viewer } from 'equirect-360-viewer';

export function PanoramaStage({ imageUrl, previewUrl }: { imageUrl: string; previewUrl?: string }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const viewer = createEquirect360Viewer(hostRef.current, {
      imageUrl,
      previewUrl,
      autoSpin: true,
    });
    return () => viewer.destroy();
  }, [imageUrl, previewUrl]);

  return <div ref={hostRef} style={{ width: '100%', height: '520px', background: '#0c0c0e' }} />;
}
```

---

## Creating Seamless 2:1 Equirectangular Panoramas & Skyboxes

`equirect-360-viewer` expects standard **`2:1` equirectangular** spherical images (`width = 2 × height`, e.g. `2048×1024`, `4096×2048`, or `8192×4096`) where the left and right edges wrap seamlessly across `±180°` longitude.

If you need custom 360° interiors, architectural virtual-tour backdrops, or game engine skyboxes without shooting on a physical 360° rig:

- **[AI 360° Panorama Generator](https://virelara.com/ai-360-panorama-generator)** — text or 1–4 room photos to seamless 2K / 4K / 8K `2:1` equirectangular panoramas.
- **[Iris360 Pro Browser Studio](https://virelara.com/iris360-pro)** — run SperidLabs Iris360 Pro online with multi-photo yaw anchoring.
- **[Pay-Once 8K Skybox Generator](https://virelara.com/skybox-ai-alternative)** — non-expiring credit alternative for Three.js, Unity, Unreal Engine, Godot, and Blender sky domes.

---

## Headless Math Utilities (Node & Browser)

All spherical projection helpers are exported separately and run without WebGL:

```js
import {
  rayToEquirectUv,
  screenPointToEquirectUv,
  computeDownsampledSize,
} from 'equirect-360-viewer';

const center = screenPointToEquirectUv({ ndcX: 0, ndcY: 0, yaw: 0, pitch: 0, fovDeg: 88, aspect: 16 / 9 });
// -> { u: 0.5, v: 0.5, lon: 0, lat: 0 }

const mobileSafe = computeDownsampledSize(8192, 4096, 4096);
// -> { width: 4096, height: 2048, scaled: true }
```

---

## License

MIT © [Virelara](https://virelara.com)

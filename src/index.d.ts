export interface EquirectUvHit {
  /** Horizontal equirectangular UV coordinate in [0, 1). Center (yaw 0) is 0.5. */
  u: number;
  /** Vertical equirectangular UV coordinate in [0, 1]. Horizon is 0.5, zenith is 0, nadir is 1. */
  v: number;
  /** Spherical longitude in radians [-PI, PI]. */
  lon: number;
  /** Spherical latitude in radians [-PI/2, PI/2]. */
  lat: number;
}

export interface CameraPose {
  yaw: number;
  pitch: number;
  fov: number;
}

export interface ScreenPickParams {
  ndcX?: number;
  ndcY?: number;
  yaw?: number;
  pitch?: number;
  fovDeg?: number;
  aspect?: number;
}

export interface TextureLoadEvent {
  stage: 'preview' | 'hd';
  width: number;
  height: number;
}

export interface Equirect360ViewerOptions {
  /** High-resolution 2:1 equirectangular image URL (e.g. 4K 4096×2048 or 8K 8192×4096). */
  imageUrl?: string;
  /** Optional lightweight Stage-1 preview URL (e.g. ~200 KB 2K WebP) painted before background HD upgrade. */
  previewUrl?: string;
  /** Delay in ms after Stage-1 preview paint before streaming the HD texture. Default: 240. */
  previewUpgradeDelayMs?: number;
  initialYaw?: number;
  initialPitch?: number;
  initialFov?: number;
  minFov?: number;
  maxFov?: number;
  maxPitch?: number;
  maxDpr?: number;
  maxTextureSize?: number;
  autoSpin?: boolean;
  /** Auto-rotation angular speed in rad/s. Default: 0.02. */
  autoSpinSpeed?: number;
  enableWheelZoom?: boolean;
  /** When true, vertical single-finger touch drags scroll the host page instead of tilting pitch. */
  lockTouchPitchForScroll?: boolean;
  crossOrigin?: string;
  onTextureLoad?: (event: TextureLoadEvent) => void;
  onInteract?: () => void;
  onError?: (error: unknown) => void;
}

export interface Equirect360ViewerInstance {
  readonly canvas: HTMLCanvasElement;
  setImage(source: { imageUrl: string; previewUrl?: string }): void;
  getCamera(): CameraPose;
  setCamera(pose: Partial<CameraPose>): void;
  setAutoSpin(enabled: boolean): void;
  pickUv(clientX: number, clientY: number): EquirectUvHit;
  destroy(): void;
}

export declare const VERT_SHADER: string;
export declare const FRAG_SHADER: string;

export declare function clamp(value: number, min: number, max: number): number;
export declare function clampPitch(rad: number, maxAbs?: number): number;
export declare function clampFov(deg: number, min?: number, max?: number): number;
export declare function wrapYaw(rad: number): number;
export declare function rayToEquirectUv(dx: number, dy: number, dz: number): EquirectUvHit;
export declare function screenPointToEquirectUv(params?: ScreenPickParams): EquirectUvHit;
export declare function computeDownsampledSize(
  width: number,
  height: number,
  maxTextureSize?: number,
): { width: number; height: number; scaled: boolean };

export declare function createEquirect360Viewer(
  target: HTMLElement | HTMLCanvasElement,
  options?: Equirect360ViewerOptions,
): Equirect360ViewerInstance;

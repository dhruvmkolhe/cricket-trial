import type { BrowserCapabilities, QualityTier, RenderBackend, RenderPreference } from './types';

let cachedCapabilities: BrowserCapabilities | null = null;

function probeWebGLContext(type: 'webgl2' | 'webgl'): { supported: boolean; renderer: string; isSoftware: boolean } {
  if (typeof document === 'undefined') {
    return { supported: false, renderer: 'node-headless', isSoftware: true };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext(type, {
      failIfMajorPerformanceCaveat: false,
      powerPreference: 'high-performance',
    }) as WebGLRenderingContext | WebGL2RenderingContext | null;
    if (!gl) {
      return { supported: false, renderer: 'none', isSoftware: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const renderer = String(gl.getParameter(param) || 'WebGL');
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
    canvas.width = 0;
    canvas.height = 0;
    return { supported: true, renderer, isSoftware };
  } catch {
    return { supported: false, renderer: 'unavailable', isSoftware: true };
  }
}

export function detectBrowserCapabilities(): BrowserCapabilities {
  if (cachedCapabilities) return cachedCapabilities;

  const wgl2 = probeWebGLContext('webgl2');
  const wgl1 = wgl2.supported ? wgl2 : probeWebGLContext('webgl');
  const isSoftwareGl = wgl2.supported ? wgl2.isSoftware : wgl1.isSoftware;
  const gpuRenderer = wgl2.supported ? wgl2.renderer : wgl1.renderer;

  const hasWindow = typeof window !== 'undefined';
  const hasNav = typeof navigator !== 'undefined';

  const webAudio =
    hasWindow &&
    (typeof window.AudioContext !== 'undefined' ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined');

  const touchSupported =
    hasWindow &&
    ('ontouchstart' in window || (hasNav && (navigator.maxTouchPoints ?? 0) > 0));

  const hardwareConcurrency = hasNav && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  const deviceMemoryGb =
    hasNav && typeof (navigator as unknown as { deviceMemory?: number }).deviceMemory === 'number'
      ? (navigator as unknown as { deviceMemory: number }).deviceMemory
      : 4;

  let recommendedBackend: RenderBackend = 'canvas2d';
  if (wgl2.supported) recommendedBackend = 'webgl2';
  else if (wgl1.supported) recommendedBackend = 'webgl1';

  let recommendedQuality: QualityTier = 'high';
  if (isSoftwareGl || recommendedBackend === 'canvas2d') {
    recommendedQuality = 'low';
  } else if (hardwareConcurrency <= 4 || deviceMemoryGb <= 4 || (touchSupported && window.innerWidth < 900)) {
    recommendedQuality = 'medium';
  }

  const dpr = hasWindow ? window.devicePixelRatio || 1 : 1;
  const resolutionScale = isSoftwareGl
    ? 1
    : recommendedQuality === 'high'
      ? Math.min(dpr, 2)
      : recommendedQuality === 'medium'
        ? Math.min(dpr, 1.5)
        : 1;

  cachedCapabilities = {
    webgl2: wgl2.supported,
    webgl1: wgl1.supported,
    isSoftwareGl,
    gpuRenderer,
    webAudio,
    touchSupported,
    hardwareConcurrency,
    deviceMemoryGb,
    recommendedQuality,
    recommendedBackend,
    resolutionScale,
  };

  return cachedCapabilities;
}

export function resolveRenderBackend(
  preference: RenderPreference,
  caps: BrowserCapabilities,
): RenderBackend {
  if (preference === 'canvas2d') return 'canvas2d';
  if (caps.webgl2) return 'webgl2';
  if (caps.webgl1) return 'webgl1';
  return 'canvas2d';
}

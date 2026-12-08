/**
 * palette.js — Reads solved ThemeCAD CSS custom properties from :root
 * and converts them into 24-bit integer sRGB hex values for Three.js.
 */

let _canvasCtx = null;

function getCanvasCtx() {
  if (_canvasCtx) return _canvasCtx;
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    _canvasCtx = c.getContext('2d', { willReadFrequently: true });
  } catch {
    _canvasCtx = null;
  }
  return _canvasCtx;
}

/**
 * Convert any valid CSS color (oklch, rgb, hsl, hex, color-mix) to 24-bit int hex.
 */
export function parseCssColorToHex(cssValue, fallbackHex = 0xffffff) {
  if (!cssValue) return fallbackHex;
  const val = String(cssValue).trim();
  if (!val) return fallbackHex;

  if (val.startsWith('#') && (val.length === 7 || val.length === 4)) {
    const hexStr =
      val.length === 4
        ? val[1] + val[1] + val[2] + val[2] + val[3] + val[3]
        : val.slice(1);
    const num = parseInt(hexStr, 16);
    if (!Number.isNaN(num)) return num;
  }

  const ctx = getCanvasCtx();
  if (ctx) {
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = val;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      if (a > 0) {
        return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
      }
    } catch {
      /* fall through */
    }
  }

  return fallbackHex;
}

/**
 * Read a CSS custom property from documentElement as a 24-bit integer hex color.
 */
export function getComputedColorHex(varName, fallbackHex = 0xffffff) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallbackHex;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  if (!raw) return fallbackHex;
  return parseCssColorToHex(raw, fallbackHex);
}

/**
 * Extract the full 3D Troggle cube & lighting palette from active ThemeCAD tokens.
 */
export function readCubePaletteFromDOM() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const style = getComputedStyle(document.documentElement);
  const read = (prop, fallback = 0xffffff) => {
    const raw = style.getPropertyValue(prop).trim();
    return raw ? parseCssColorToHex(raw, fallback) : fallback;
  };

  const canvas = read('--color-canvas', 0x090d15);
  const text = read('--color-text', 0xe3ecf7);
  const textMuted = read('--color-text-muted', 0x9da5b0);
  const brand = read('--color-brand', 0x55abf8);
  const brandHover = read('--color-brand-hover', brand);
  const accent = read('--color-accent', 0xb88cf2);
  const warning = read('--color-warning', 0xde9232);
  const cubeBase = read('--color-cube-base', brand);
  const cubeDim = read('--color-cube-dim', textMuted);
  const cubeCursor = read('--color-cube-cursor', accent);
  const lightSky = read('--color-light-sky', text);
  const lightGround = read('--color-light-ground', canvas);

  return {
    base: cubeBase,
    baseLetter: text,
    dim: cubeDim,
    dimLetter: textMuted,
    selected: brand,
    selectedLetter: brandHover,
    legal: accent,
    legalLetter: accent,
    cursor: cubeCursor,
    cursorLetter: cubeCursor,
    hint: warning,
    hintLetter: warning,
    halo: canvas,
    lightSky,
    lightGround,
  };
}
